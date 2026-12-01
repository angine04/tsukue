import {
  LimitQuerySchema,
  SendNewsletterInputSchema,
  SubscriberStatus,
} from "@tsukue/schemas";
import type {
  AdminSubscriber,
  NewsletterSendResult,
  SubscriberStatus as SubscriberStatusValue,
} from "@tsukue/types";
import {
  createMailProvider,
  newsletterTemplate,
  unsubscribeHeaders,
} from "@tsukue/mail";
import type { AdminApp } from "../admin/routes.js";
import { decryptEmail } from "../crypto.js";
import { sendLoggedMail } from "../mail/log.js";
import { insertAuditEntry } from "../store.js";
import { newsletterLink } from "./links.js";
import {
  countSubscribersByStatus,
  getActiveSubscriberById,
  listSubscribersByStatus,
  type SubscriberRow,
} from "./store.js";

const DELIVERY_BATCH_LIMIT = 6;
const RUNNER_LEASE_SECONDS = 90;

function fail(code: string, message: string) {
  return { ok: false as const, error: { code, message } };
}

/** `ada@example.com` -> `a***@example.com`. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at <= 0) return "***";
  return `${email.slice(0, 1)}***${email.slice(at)}`;
}

/**
 * The address, reduced to something a moderator can recognise.
 *
 * Decrypted only in order to be masked, and the mask is all that leaves the
 * server. A list of masked addresses still tells an operator that somebody
 * subscribed and when, without putting every reader's address into a response
 * body, a browser's memory, and whatever sits between them.
 */
async function toAdminSubscriber(
  row: SubscriberRow,
  encryptionKey: string | undefined,
): Promise<AdminSubscriber> {
  let emailMasked = "(unreadable)";
  if (encryptionKey) {
    try {
      emailMasked = maskEmail(
        await decryptEmail(row.email_encrypted, encryptionKey),
      );
    } catch {
      // A rotated key leaves rows it cannot read. Saying so is better than a
      // blank, and much better than failing the whole list over one row.
      emailMasked = "(unreadable)";
    }
  }

  return {
    id: row.id,
    emailMasked,
    status: row.status as SubscriberStatusValue,
    createdAt: row.created_at,
    confirmedAt: row.confirmed_at ?? undefined,
    unsubscribedAt: row.unsubscribed_at ?? undefined,
  };
}

/**
 * The newsletter half of the admin API.
 *
 * Registered onto the admin app rather than built as one of its own, so these
 * routes sit behind exactly the authentication and origin checks the comment
 * routes do — there is no second place for that to be got wrong.
 */
export function registerNewsletterAdminRoutes(app: AdminApp): void {
  app.get("/admin/subscribers", async (c) => {
    const parsed = SubscriberStatus.safeParse(
      c.req.query("status") ?? "active",
    );
    if (!parsed.success) {
      return c.json(fail("INVALID_STATUS", "Unknown status filter."), 400);
    }

    const limit = LimitQuerySchema.safeParse(c.req.query("limit") ?? "100");
    if (!limit.success) {
      return c.json(
        fail("INVALID_LIMIT", "The limit must be a small positive number."),
        400,
      );
    }

    const rows = await listSubscribersByStatus(c.env.DB, {
      status: parsed.data,
      limit: limit.data,
    });
    const counts = await countSubscribersByStatus(c.env.DB);

    return c.json({
      ok: true as const,
      data: {
        subscribers: await Promise.all(
          rows.map((row) => toAdminSubscriber(row, c.env.EMAIL_ENCRYPTION_KEY)),
        ),
        counts,
      },
    });
  });

  /** Each request claims a small slice from the persisted campaign delivery set. */
  app.post("/admin/newsletter/send", async (c) => {
    let payload: unknown;
    try {
      payload = await c.req.json();
    } catch {
      return c.json(fail("INVALID_REQUEST", "Request body must be JSON."), 400);
    }

    const parsed = SendNewsletterInputSchema.safeParse(payload);
    if (!parsed.success) {
      return c.json(
        fail(
          "INVALID_REQUEST",
          "A campaign ID, subject and body are required.",
        ),
        400,
      );
    }

    const now = new Date();
    const encryptionKey = c.env.EMAIL_ENCRYPTION_KEY;
    const from = c.env.MAIL_FROM;
    let providerConfigured = false;
    try {
      providerConfigured = Boolean(createMailProvider(c.env));
    } catch {
      providerConfigured = false;
    }
    if (!encryptionKey || !from || !providerConfigured) {
      const reason = "Sending mail is not configured.";
      await sendLoggedMail(c.env, { category: "newsletter", reason });
      const existing = await c.env.DB.prepare(
        "SELECT id FROM newsletter_campaigns WHERE id = ?",
      )
        .bind(parsed.data.campaignId)
        .first<{ id: string }>();
      return existing
        ? c.json(fail("CAMPAIGN_PAUSED", reason), 503)
        : c.json(fail("NOT_CONFIGURED", reason), 500);
    }

    await c.env.DB.prepare(
      `INSERT OR IGNORE INTO newsletter_campaigns (id, subject, body, created_at)
       VALUES (?, ?, ?, ?)`,
    )
      .bind(
        parsed.data.campaignId,
        parsed.data.subject,
        parsed.data.body,
        now.toISOString(),
      )
      .run();
    const campaign = await c.env.DB.prepare(
      "SELECT id, subject, body, completed_at FROM newsletter_campaigns WHERE id = ?",
    )
      .bind(parsed.data.campaignId)
      .first<{
        id: string;
        subject: string;
        body: string;
        completed_at: string | null;
      }>();
    if (
      !campaign ||
      campaign.subject !== parsed.data.subject ||
      campaign.body !== parsed.data.body
    ) {
      return c.json(
        fail("CAMPAIGN_CONFLICT", "Campaign details do not match."),
        409,
      );
    }

    const runnerToken = crypto.randomUUID();
    const leaseUntil = new Date(
      Date.now() + RUNNER_LEASE_SECONDS * 1000,
    ).toISOString();
    const lease = await c.env.DB.prepare(
      `UPDATE newsletter_campaigns SET lease_token = ?, lease_until = ?
       WHERE id = ? AND (lease_until IS NULL OR lease_until < ?)
       RETURNING id`,
    )
      .bind(runnerToken, leaseUntil, campaign.id, now.toISOString())
      .all<{ id: string }>();

    if (lease.results.length === 1) {
      await c.env.DB.prepare(
        `UPDATE newsletter_deliveries SET status = 'uncertain', error = 'Runner ended during delivery'
         WHERE campaign_id = ? AND status = 'sending'`,
      )
        .bind(campaign.id)
        .run();

      await c.env.DB.prepare(
        `UPDATE newsletter_deliveries SET status = 'skipped'
         WHERE campaign_id = ? AND status = 'queued'
           AND NOT EXISTS (
             SELECT 1 FROM newsletter_subscribers s
             WHERE s.id = newsletter_deliveries.subscriber_id AND s.status = 'active'
           )`,
      )
        .bind(campaign.id)
        .run();

      for (let index = 0; index < DELIVERY_BATCH_LIMIT; index += 1) {
        const claimToken = crypto.randomUUID();
        const claim = await c.env.DB.prepare(
          `UPDATE newsletter_deliveries SET status = 'sending', claim_token = ?, claimed_at = ?
           WHERE campaign_id = ? AND status = 'queued'
             AND subscriber_id = (
               SELECT d.subscriber_id FROM newsletter_deliveries d
               JOIN newsletter_subscribers s ON s.id = d.subscriber_id
               WHERE d.campaign_id = ? AND d.status = 'queued' AND s.status = 'active'
               ORDER BY d.subscriber_id LIMIT 1
             ) RETURNING subscriber_id`,
        )
          .bind(claimToken, new Date().toISOString(), campaign.id, campaign.id)
          .all<{ subscriber_id: string }>();
        const delivery = claim.results[0];
        if (!delivery) break;

        const row = await getActiveSubscriberById(
          c.env.DB,
          delivery.subscriber_id,
        );
        if (!row) {
          await c.env.DB.prepare(
            `UPDATE newsletter_deliveries SET status = 'skipped', claim_token = NULL
             WHERE campaign_id = ? AND subscriber_id = ? AND claim_token = ?`,
          )
            .bind(campaign.id, delivery.subscriber_id, claimToken)
            .run();
          continue;
        }

        let deliveryStatus: "sent" | "failed" | "uncertain" = "sent";
        let deliveryError: string | null = null;
        let to: string;
        try {
          to = await decryptEmail(row.email_encrypted, encryptionKey);
        } catch (error) {
          deliveryStatus = "failed";
          deliveryError = "The subscriber's address could not be decrypted.";
          await sendLoggedMail(c.env, {
            category: "newsletter",
            reason: deliveryError,
          });
          console.error(
            `Newsletter delivery failed for ${row.id}: ${String(error)}`,
          );
          await c.env.DB.prepare(
            `UPDATE newsletter_deliveries SET status = ?, error = ?, claim_token = NULL
             WHERE campaign_id = ? AND subscriber_id = ? AND claim_token = ?`,
          )
            .bind(
              deliveryStatus,
              deliveryError,
              campaign.id,
              delivery.subscriber_id,
              claimToken,
            )
            .run();
          continue;
        }

        const stillActive = await getActiveSubscriberById(c.env.DB, row.id);
        if (!stillActive) {
          await c.env.DB.prepare(
            `UPDATE newsletter_deliveries SET status = 'skipped', claim_token = NULL
             WHERE campaign_id = ? AND subscriber_id = ? AND claim_token = ?`,
          )
            .bind(campaign.id, delivery.subscriber_id, claimToken)
            .run();
          continue;
        }
        const unsubscribeUrl = newsletterLink(
          "/unsubscribe",
          row.unsubscribe_token,
        );
        const sendResult = await sendLoggedMail(c.env, {
          category: "newsletter",
          message: {
            to,
            from,
            subject: campaign.subject,
            html: newsletterTemplate({
              subject: campaign.subject,
              body: campaign.body,
              unsubscribeUrl,
            }),
            headers: unsubscribeHeaders(unsubscribeUrl),
          },
        });
        if (!sendResult.ok) {
          deliveryStatus = "uncertain";
          deliveryError =
            "Provider response failed or was unreachable; delivery outcome is uncertain.";
          console.error(
            `Newsletter delivery outcome is uncertain for ${row.id}: ${sendResult.error}`,
          );
        }

        await c.env.DB.prepare(
          `UPDATE newsletter_deliveries SET status = ?, error = ?, claim_token = NULL
           WHERE campaign_id = ? AND subscriber_id = ? AND claim_token = ?`,
        )
          .bind(
            deliveryStatus,
            deliveryError,
            campaign.id,
            delivery.subscriber_id,
            claimToken,
          )
          .run();
      }

      await c.env.DB.prepare(
        `UPDATE newsletter_campaigns SET lease_token = NULL, lease_until = NULL
         WHERE id = ? AND lease_token = ?`,
      )
        .bind(campaign.id, runnerToken)
        .run();
    }

    const { results: totals } = await c.env.DB.prepare(
      `SELECT status, COUNT(*) AS count FROM newsletter_deliveries
       WHERE campaign_id = ? GROUP BY status`,
    )
      .bind(campaign.id)
      .all<{ status: string; count: number }>();
    const progress: Record<string, number> = {};
    for (const row of totals) progress[row.status] = row.count;
    const queued = progress.queued ?? 0;
    const sending = progress.sending ?? 0;
    const complete = queued === 0 && sending === 0;
    const result: NewsletterSendResult = {
      campaignId: campaign.id,
      sent: progress.sent ?? 0,
      failed: progress.failed ?? 0,
      skipped: progress.skipped ?? 0,
      uncertain: progress.uncertain ?? 0,
      queued,
      complete,
      busy: lease.results.length === 0,
    };

    if (complete && !campaign.completed_at) {
      const completed = await c.env.DB.prepare(
        `UPDATE newsletter_campaigns SET completed_at = ?
         WHERE id = ? AND completed_at IS NULL RETURNING id`,
      )
        .bind(new Date().toISOString(), campaign.id)
        .all<{ id: string }>();
      if (completed.results.length === 1) {
        await insertAuditEntry(c.env.DB, {
          id: crypto.randomUUID(),
          action: "newsletter.send",
          entityType: "newsletter",
          entityId: campaign.id,
          actor: c.get("actor"),
          details: `"${campaign.subject.slice(0, 120)}": sent ${result.sent}, failed ${result.failed}, skipped ${result.skipped}, uncertain ${result.uncertain}`,
          createdAt: new Date().toISOString(),
        });
      }
    }
    return c.json({ ok: true as const, data: result });
  });
}
