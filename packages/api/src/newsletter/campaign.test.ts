import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiEnv } from "../env.js";
import type { NewsletterSendResult } from "@tsukue/types";
import type { AdminAuthEnv } from "../admin/auth.js";
import { createAdminApp } from "../admin/routes.js";
import { encryptEmail } from "../crypto.js";
import { createTestD1, type TestD1 } from "../test/d1.js";
import {
  admitPendingSubscriber,
  confirmSubscriber,
  unsubscribeSubscriber,
  type NewSubscriber,
} from "./store.js";
import { createNewsletterApp } from "./routes.js";

const KEY = btoa(
  String.fromCharCode(...Array.from({ length: 32 }, (_, index) => index + 1)),
);
const MAIL_ENDPOINT = "https://mail.example.test/send";
type CampaignProgress = NewsletterSendResult;
const MIGRATIONS = [
  "0002_newsletter.sql",
  "0003_admin_audit_log.sql",
  "0008_mail_log.sql",
  "0010_newsletter_campaigns.sql",
];

let testDb: TestD1;

afterEach(() => {
  vi.unstubAllGlobals();
  testDb?.close();
});

function createNewsletterDatabase(): TestD1 {
  const database = createTestD1();
  for (const migration of MIGRATIONS) {
    database.exec(
      readFileSync(
        new URL(`../../../../migrations/${migration}`, import.meta.url),
        "utf8",
      ),
    );
  }
  return database;
}

function newSubscriber(overrides: Partial<NewSubscriber> = {}): NewSubscriber {
  return {
    id: crypto.randomUUID(),
    emailHash: crypto.randomUUID(),
    emailEncrypted: "encrypted-address",
    confirmToken: crypto.randomUUID(),
    unsubscribeToken: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("newsletter SQL transitions", () => {
  it("admits one token inside cooldown and invalidates old tokens only after a permitted resubscribe", async () => {
    testDb = createNewsletterDatabase();
    const original = newSubscriber();
    expect(await admitPendingSubscriber(testDb.DB, original, 15)).toBe(true);

    const immediateRetry = newSubscriber({
      emailHash: original.emailHash,
      confirmToken: "replacement-token-too-soon",
    });
    const competingRetry = newSubscriber({
      emailHash: original.emailHash,
      confirmToken: "another-confirm-token",
    });
    expect(
      await Promise.all([
        admitPendingSubscriber(testDb.DB, immediateRetry, 15),
        admitPendingSubscriber(testDb.DB, competingRetry, 15),
      ]),
    ).toEqual([false, false]);
    expect(
      testDb.sqlite
        .prepare(
          "SELECT confirm_token FROM newsletter_subscribers WHERE id = ?",
        )
        .get(original.id),
    ).toEqual({ confirm_token: original.confirmToken });

    testDb.sqlite
      .prepare("UPDATE newsletter_subscribers SET created_at = ? WHERE id = ?")
      .run(new Date(Date.now() - 60 * 60_000).toISOString(), original.id);
    expect(await admitPendingSubscriber(testDb.DB, immediateRetry, 15)).toBe(
      true,
    );
    expect(
      await confirmSubscriber(testDb.DB, {
        id: original.id,
        token: original.confirmToken,
        confirmedAt: new Date().toISOString(),
      }),
    ).toBe(false);
    expect(
      await confirmSubscriber(testDb.DB, {
        id: original.id,
        token: immediateRetry.confirmToken,
        confirmedAt: new Date().toISOString(),
      }),
    ).toBe(true);
    const activeRetry = newSubscriber({
      emailHash: original.emailHash,
      confirmToken: "must-not-replace-active-token",
    });
    expect(await admitPendingSubscriber(testDb.DB, activeRetry, 15)).toBe(
      false,
    );
    expect(
      testDb.sqlite
        .prepare(
          "SELECT confirm_token, status FROM newsletter_subscribers WHERE id = ?",
        )
        .get(original.id),
    ).toEqual({ confirm_token: immediateRetry.confirmToken, status: "active" });
  });

  it("lets a valid unsubscribe win over a later confirmation update", async () => {
    testDb = createNewsletterDatabase();
    const subscriber = newSubscriber();
    await admitPendingSubscriber(testDb.DB, subscriber, 15);

    await unsubscribeSubscriber(testDb.DB, {
      id: subscriber.id,
      unsubscribedAt: new Date().toISOString(),
    });
    const confirmed = await confirmSubscriber(testDb.DB, {
      id: subscriber.id,
      token: subscriber.confirmToken,
      confirmedAt: new Date().toISOString(),
    });

    expect(confirmed).toBe(false);
    expect(
      testDb.sqlite
        .prepare("SELECT status FROM newsletter_subscribers WHERE id = ?")
        .get(subscriber.id),
    ).toEqual({ status: "unsubscribed" });
  });
  it("leaves a prefetched confirmation pending until the no-JavaScript form posts", async () => {
    testDb = createNewsletterDatabase();
    const subscriber = newSubscriber({ confirmToken: "form-token" });
    await admitPendingSubscriber(testDb.DB, subscriber, 15);
    const app = createNewsletterApp();

    const scan = await app.request(
      "/newsletter/confirm?token=form-token",
      undefined,
      { DB: testDb.DB },
    );
    expect(scan.status).toBe(200);
    expect(scan.headers.get("cache-control")).toContain("no-store");
    expect(scan.headers.get("x-robots-tag")).toContain("noindex");
    expect(await scan.text()).toContain('name="token" value="form-token"');
    expect(
      testDb.sqlite
        .prepare("SELECT status FROM newsletter_subscribers WHERE id = ?")
        .get(subscriber.id),
    ).toEqual({ status: "pending" });

    const confirm = await app.request(
      "/newsletter/confirm",
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: "form-token" }).toString(),
      },
      { DB: testDb.DB },
    );
    expect(confirm.status).toBe(303);
    expect(
      testDb.sqlite
        .prepare("SELECT status FROM newsletter_subscribers WHERE id = ?")
        .get(subscriber.id),
    ).toEqual({ status: "active" });
  });
});

describe("resumable newsletter campaigns", () => {
  it("delivers every snapshotted subscriber across bounded calls and re-enters without resending", async () => {
    testDb = createNewsletterDatabase();
    const calls: string[] = [];
    const deliveredRecipients: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown, init?: { body?: unknown }) => {
        calls.push(String(url));
        if (String(url) === MAIL_ENDPOINT) {
          deliveredRecipients.push(JSON.parse(String(init?.body)).to);
        }
        return new Response("", { status: 202 });
      }),
    );

    for (let index = 0; index < 41; index += 1) {
      const id = `subscriber-${index.toString().padStart(2, "0")}`;
      const email = `reader-${index}@example.test`;
      const emailEncrypted = await encryptEmail(email, KEY);
      const joinedAt =
        index === 0 ? "2000-01-01T00:00:00.000Z" : "2020-01-01T00:00:00.000Z";
      testDb.sqlite
        .prepare(
          `INSERT INTO newsletter_subscribers
           (id, email_encrypted, email_hash, status, confirm_token, unsubscribe_token, created_at, confirmed_at)
           VALUES (?, ?, ?, 'active', NULL, ?, ?, '2020-01-01T00:00:00.000Z')`,
        )
        .run(
          id,
          emailEncrypted,
          `hash-${index}`,
          `unsubscribe-${index}`,
          joinedAt,
        );
    }

    const env = {
      ...testDb,
      ADMIN_TOKEN: "admin-token",
      HASH_SALT: "test-salt",
      EMAIL_ENCRYPTION_KEY: KEY,
      MAIL_PROVIDER: "http",
      MAIL_ENDPOINT,
      MAIL_FROM: "Tsukue <news@example.test>",
    } as ApiEnv & AdminAuthEnv;
    const headers = {
      authorization: "Bearer admin-token",
      "content-type": "application/json",
    };
    const campaignId = crypto.randomUUID();
    const body = JSON.stringify({
      campaignId,
      subject: "A letter",
      body: "<p>Hello</p>",
    });
    const app = createAdminApp();

    async function advanceCampaign() {
      const response = await app.request(
        "/admin/newsletter/send",
        { method: "POST", headers, body },
        env,
      );
      expect(response.status).toBe(200);
      const payload = (await response.json()) as {
        ok: true;
        data: CampaignProgress;
      };
      return payload.data;
    }

    const simultaneous = await Promise.all([
      advanceCampaign(),
      advanceCampaign(),
    ]);
    expect(calls.filter((url) => url === MAIL_ENDPOINT)).toHaveLength(6);
    let progress: CampaignProgress =
      simultaneous.find((result) => !result.busy) ?? simultaneous[0];
    while (!progress.complete) progress = await advanceCampaign();

    // A later import must not join a campaign that already finished, even if
    // the imported subscription predates it or lacks a confirmation timestamp.
    testDb.sqlite
      .prepare(
        `INSERT INTO newsletter_subscribers
       (id, email_encrypted, email_hash, status, unsubscribe_token, created_at)
       VALUES ('late-import', ?, 'late-hash', 'active', 'late-unsubscribe', ?)`,
      )
      .run(
        await encryptEmail("late@example.test", KEY),
        new Date().toISOString(),
      );

    const reentered = await app.request(
      "/admin/newsletter/send",
      { method: "POST", headers, body },
      env,
    );
    const completedAgain = (await reentered.json()) as {
      ok: true;
      data: NonNullable<typeof progress>;
    };

    expect(calls.filter((url) => url === MAIL_ENDPOINT)).toHaveLength(41);
    expect(deliveredRecipients).toContain("reader-0@example.test");
    expect(progress).toMatchObject({
      sent: 41,
      failed: 0,
      skipped: 0,
      uncertain: 0,
      queued: 0,
      complete: true,
    });
    expect(completedAgain.data.sent).toBe(41);
    expect(
      testDb.sqlite
        .prepare(
          "SELECT status, COUNT(*) AS count FROM newsletter_deliveries GROUP BY status",
        )
        .all(),
    ).toEqual([{ status: "sent", count: 41 }]);
  });
  it("records ambiguous provider failures and never retries them on re-entry", async () => {
    testDb = createNewsletterDatabase();
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        calls.push(String(url));
        throw new Error("connection lost after handoff");
      }),
    );
    const emailEncrypted = await encryptEmail("reader@example.test", KEY);
    testDb.sqlite
      .prepare(
        `INSERT INTO newsletter_subscribers
         (id, email_encrypted, email_hash, status, unsubscribe_token, created_at, confirmed_at)
         VALUES ('reader', ?, 'reader-hash', 'active', 'unsubscribe', ?, ?)`,
      )
      .run(
        emailEncrypted,
        "2020-01-01T00:00:00.000Z",
        "2020-01-01T00:00:00.000Z",
      );
    const env = {
      DB: testDb.DB,
      ADMIN_TOKEN: "admin-token",
      HASH_SALT: "test-salt",
      EMAIL_ENCRYPTION_KEY: KEY,
      MAIL_PROVIDER: "http",
      MAIL_ENDPOINT,
      MAIL_FROM: "Tsukue <news@example.test>",
    } as ApiEnv & AdminAuthEnv;
    const headers = {
      authorization: "Bearer admin-token",
      "content-type": "application/json",
    };
    const body = JSON.stringify({
      campaignId: crypto.randomUUID(),
      subject: "A letter",
      body: "<p>Hello</p>",
    });
    const app = createAdminApp();
    const first = await app.request(
      "/admin/newsletter/send",
      { method: "POST", headers, body },
      env,
    );
    const firstPayload = (await first.json()) as {
      ok: true;
      data: CampaignProgress;
    };
    const second = await app.request(
      "/admin/newsletter/send",
      { method: "POST", headers, body },
      env,
    );

    expect(firstPayload.data).toMatchObject({
      complete: true,
      sent: 0,
      uncertain: 1,
    });
    expect(await second.json()).toMatchObject({
      data: { uncertain: 1, sent: 0 },
    });
    expect(calls.filter((url) => url === MAIL_ENDPOINT)).toHaveLength(1);
    expect(
      testDb.sqlite
        .prepare(
          "SELECT status FROM newsletter_deliveries WHERE subscriber_id = 'reader'",
        )
        .get(),
    ).toEqual({ status: "uncertain" });
  });

  it("refuses an unconfigured provider before creating a campaign", async () => {
    testDb = createNewsletterDatabase();
    const env = { DB: testDb.DB, ADMIN_TOKEN: "admin-token" } as ApiEnv &
      AdminAuthEnv;
    const response = await createAdminApp().request(
      "/admin/newsletter/send",
      {
        method: "POST",
        headers: {
          authorization: "Bearer admin-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          campaignId: crypto.randomUUID(),
          subject: "A letter",
          body: "<p>Hello</p>",
        }),
      },
      env,
    );

    expect(response.status).toBe(500);
    expect(
      testDb.sqlite
        .prepare("SELECT COUNT(*) AS count FROM newsletter_campaigns")
        .get(),
    ).toEqual({ count: 0 });
  });

  it("keeps a paused campaign and its recipient queue when mail is disabled", async () => {
    testDb = createNewsletterDatabase();
    const campaignId = "7f62f27f-3c64-4e8f-8f7e-cdcfb2c211be";
    testDb.sqlite
      .prepare(
        `INSERT INTO newsletter_subscribers
       (id, email_encrypted, email_hash, status, unsubscribe_token, created_at)
       VALUES ('reader', ?, 'reader-hash', 'active', 'unsubscribe', '2020-01-01')`,
      )
      .run(await encryptEmail("reader@example.test", KEY));
    testDb.sqlite
      .prepare(
        "INSERT INTO newsletter_campaigns (id, subject, body, created_at) VALUES (?, 'A letter', '<p>Hello</p>', '2026-09-01')",
      )
      .run(campaignId);
    const response = await createAdminApp().request(
      "/admin/newsletter/send",
      {
        method: "POST",
        headers: {
          authorization: "Bearer admin-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          campaignId,
          subject: "A letter",
          body: "<p>Hello</p>",
        }),
      },
      { DB: testDb.DB, ADMIN_TOKEN: "admin-token" },
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      ok: false,
      error: { code: "CAMPAIGN_PAUSED" },
    });
    expect(
      testDb.sqlite
        .prepare(
          "SELECT campaign_id, subscriber_id, status FROM newsletter_deliveries",
        )
        .all(),
    ).toEqual([
      { campaign_id: campaignId, subscriber_id: "reader", status: "queued" },
    ]);
  });
});
