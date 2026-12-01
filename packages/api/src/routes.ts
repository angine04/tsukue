import { Hono } from "hono";
import {
  CommentIdSchema,
  CommentQuerySchema,
  CreateCommentSchema,
  HoneypotInputSchema,
} from "@tsukue/schemas";
import { adminNotificationTemplate } from "@tsukue/mail";
import type { PublicCommentThread } from "@tsukue/types";
import { encryptEmail, hashEmail, hashIdentifier } from "./crypto.js";
import type { ApiEnv } from "./env.js";
import {
  COMMENT_LIMITS,
  countRecentDuplicates,
  countRecentSubmissions,
  isOverLinkLimit,
} from "./limits.js";
import {
  getComment,
  insertComment,
  insertReport,
  listApprovedComments,
  resolveReplyParent,
  toPublicComment,
} from "./store.js";
import { verifyTurnstile } from "./turnstile.js";
import { registerNotificationRoutes } from "./notifications/routes.js";
import { sendLoggedMail } from "./mail/log.js";

/**
 * The honeypot field. A real form leaves it empty; a bot filling every input it
 * finds does not. Its shape is validated separately so a failure never names
 * the trap field to a bot.
 *
 * Exported so the tests name it the way the route does instead of repeating the
 * string and drifting from it.
 */
export const HONEYPOT_FIELD = "website";

type ErrorCode =
  | "INVALID_REQUEST"
  | "INVALID_COMMENT_BODY"
  | "COMMENT_TOO_LONG"
  | "TOO_MANY_LINKS"
  | "TURNSTILE_FAILED"
  | "RATE_LIMITED"
  | "DUPLICATE_COMMENT"
  | "COMMENT_NOT_FOUND"
  | "NOT_CONFIGURED";

function fail(code: ErrorCode, message: string) {
  return { ok: false as const, error: { code, message } };
}

/** Shared so the two error responses below cannot drift in wording. */
const NOT_CONFIGURED_MESSAGE =
  "Comments are not available right now. Please try again later.";

export function createCommentsApp() {
  const app = new Hono<{ Bindings: ApiEnv }>();

  /**
   * Approved comments for one post, threaded one level deep.
   *
   * This handler only shapes the response. What is public is decided by
   * `listApprovedComments`, whose SQL filters on status — nothing downstream
   * gets a chance to publish a pending comment by forgetting a check.
   */
  app.get("/comments", async (c) => {
    const parsed = CommentQuerySchema.safeParse({
      slug: c.req.query("slug"),
      lang: c.req.query("lang") || undefined,
    });

    if (!parsed.success) {
      return c.json(fail("INVALID_REQUEST", "A post slug is required."), 400);
    }

    const rows = await listApprovedComments(c.env.DB, parsed.data);

    const threads: PublicCommentThread[] = [];
    const byParent = new Map<string, PublicCommentThread>();

    for (const row of rows) {
      const comment = toPublicComment(row);
      const parent = comment.parentId
        ? byParent.get(comment.parentId)
        : undefined;

      if (parent) {
        parent.replies.push(comment);
        continue;
      }

      // Either a top-level comment, or a reply whose parent is not approved.
      // A detached reply is shown as a thread of its own rather than dropped:
      // the author wrote something, and hiding it would look like it was
      // rejected when it was only its parent that was.
      const thread: PublicCommentThread = { comment, replies: [] };
      threads.push(thread);
      byParent.set(comment.id, thread);
    }

    const total = threads.reduce(
      (count, thread) => count + 1 + thread.replies.length,
      0,
    );

    return c.json({ ok: true as const, data: { threads, total } });
  });

  /**
   * Accepts a comment, from a person or otherwise. Everything is stored
   * `pending` (AGENTS 14: no auto-publish in v1), so the most a passing spam
   * can do is appear in a moderation queue.
   */
  app.post("/comments", async (c) => {
    // Configuration that the request cannot supply. Both are checked before
    // anything else, because a missing secret is our fault and should read as
    // a server problem rather than as the submitter failing a challenge.
    const salt = c.env.HASH_SALT;
    if (!salt || !c.env.TURNSTILE_SECRET) {
      console.error(
        "Comment submission rejected: HASH_SALT or TURNSTILE_SECRET is not configured.",
      );
      return c.json(fail("NOT_CONFIGURED", NOT_CONFIGURED_MESSAGE), 500);
    }

    let payload: unknown;
    try {
      payload = await c.req.json();
    } catch {
      return c.json(fail("INVALID_REQUEST", "Request body must be JSON."), 400);
    }

    const parsed = CreateCommentSchema.safeParse(payload);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      if (issue?.path[0] === "body") {
        const tooLong = issue.code === "too_big";
        return c.json(
          fail(
            tooLong ? "COMMENT_TOO_LONG" : "INVALID_COMMENT_BODY",
            tooLong
              ? `Comment body must be at most ${COMMENT_LIMITS.body.max} characters.`
              : "Comment body is required.",
          ),
          400,
        );
      }
      return c.json(
        fail("INVALID_REQUEST", "Check the submitted fields and try again."),
        400,
      );
    }

    const input = parsed.data;

    // The honeypot short-circuits everything else: a bot that filled it never
    // loaded the widget, so asking Turnstile about it would only add a delay
    // that distinguishes this path from a success.
    //
    // It also stores nothing, and runs before the hashing and encryption below.
    // Storing these made every rejected request a write — on the one branch
    // that reaches the database before Turnstile and before the rate limit, so
    // a script filling a single hidden field was the cheapest possible way to
    // spend the database's quota: no challenge to solve, no limit to trip, five
    // rows written per request. A flood is visible in the logs instead, which
    // is where a volume problem gets diagnosed anyway.
    //
    // The response is the accepted one, field for field. A trap that answers
    // differently only works once.
    const honeypot = HoneypotInputSchema.safeParse(payload);
    if (!honeypot.success) {
      return c.json(
        fail("INVALID_REQUEST", "Check the submitted fields and try again."),
        400,
      );
    }
    if ((honeypot.data.website ?? "").trim() !== "") {
      console.warn(`Honeypot: discarded a submission for "${input.slug}".`);
      return c.json(
        {
          ok: true as const,
          data: { id: crypto.randomUUID(), status: "pending" },
        },
        201,
      );
    }

    const now = new Date();
    const ip = c.req.header("cf-connecting-ip");
    const userAgent = c.req.header("user-agent");

    const storage = {
      id: crypto.randomUUID(),
      slug: input.slug,
      lang: input.lang,
      authorName: input.authorName,
      body: input.body,
      createdAt: now.toISOString(),
      ipHash: ip ? await hashIdentifier(ip, salt) : undefined,
      userAgentHash: userAgent
        ? await hashIdentifier(userAgent, salt)
        : undefined,
      authorEmailHash: input.authorEmail
        ? await hashEmail(input.authorEmail, salt)
        : undefined,
      authorEmailEncrypted:
        input.authorEmail && c.env.EMAIL_ENCRYPTION_KEY
          ? await encryptEmail(input.authorEmail, c.env.EMAIL_ENCRYPTION_KEY)
          : undefined,
    };

    const turnstile = await verifyTurnstile({
      secret: c.env.TURNSTILE_SECRET,
      token: input.turnstileToken,
      remoteIp: ip,
    });
    if (!turnstile.ok) {
      console.warn(`Turnstile rejected a comment: ${turnstile.reason}`);
      return c.json(
        fail(
          "TURNSTILE_FAILED",
          "Could not verify that you are human. Please try again.",
        ),
        403,
      );
    }

    if (isOverLinkLimit(input.body)) {
      return c.json(
        fail(
          "TOO_MANY_LINKS",
          `Comments may contain at most ${COMMENT_LIMITS.maxLinks} links.`,
        ),
        400,
      );
    }

    if (storage.ipHash) {
      const recent = await countRecentSubmissions(
        c.env.DB,
        storage.ipHash,
        now,
      );
      if (recent >= COMMENT_LIMITS.maxPerWindow) {
        return c.json(
          fail(
            "RATE_LIMITED",
            "Too many comments from here in a short time. Please try again later.",
          ),
          429,
        );
      }
    }
    const duplicates = await countRecentDuplicates(
      c.env.DB,
      {
        slug: input.slug,
        lang: input.lang,
        authorName: input.authorName,
        body: input.body,
      },
      now,
    );
    if (duplicates > 0) {
      return c.json(
        fail("DUPLICATE_COMMENT", "That comment has already been submitted."),
        409,
      );
    }

    let parentId: string | undefined;
    if (input.parentId) {
      const resolved = await resolveReplyParent(c.env.DB, {
        parentId: input.parentId,
        slug: input.slug,
        lang: input.lang,
      });
      if (!resolved) {
        return c.json(
          fail("INVALID_REQUEST", "That comment is no longer available."),
          400,
        );
      }
      parentId = resolved;
    }

    try {
      await insertComment(c.env.DB, {
        ...storage,
        parentId,
        status: "pending",
      });
    } catch (error) {
      const message = String(error);
      if (message.includes("DUPLICATE_COMMENT")) {
        return c.json(
          fail("DUPLICATE_COMMENT", "That comment has already been submitted."),
          409,
        );
      }
      if (message.includes("COMMENT_RATE_LIMIT")) {
        return c.json(
          fail(
            "RATE_LIMITED",
            "Too many comments from here in a short time. Please try again later.",
          ),
          429,
        );
      }
      throw error;
    }
    await notifyAdmin(c.env, {
      commentAuthor: input.authorName,
      commentBody: input.body,
      postSlug: input.slug,
    });

    return c.json(
      { ok: true as const, data: { id: storage.id, status: "pending" } },
      201,
    );
  });

  /**
   * Flags a comment for a moderator (AGENTS 13.3).
   *
   * Unlike submitting, this asks for no challenge: a flag costs one row per
   * source per comment — the unique index enforces that — and making somebody
   * prove they are human before they can complain is a good way to hear about a
   * bad comment only from people who like solving puzzles. The window below is
   * what bounds a script instead.
   *
   * The answer never says whether this source had already flagged it, or where
   * the comment is in moderation: a report is a signal to the site, not a
   * request with an outcome to report back on.
   */
  app.post("/comments/:id/report", async (c) => {
    const salt = c.env.HASH_SALT;
    if (!salt) {
      console.error("Report rejected: HASH_SALT is not configured.");
      return c.json(fail("NOT_CONFIGURED", NOT_CONFIGURED_MESSAGE), 500);
    }

    const parsedId = CommentIdSchema.safeParse(c.req.param("id"));
    if (!parsedId.success) {
      return c.json(
        fail("INVALID_REQUEST", "That comment id is invalid."),
        400,
      );
    }

    const id = parsedId.data;
    const comment = await getComment(c.env.DB, id);
    if (!comment) {
      return c.json(fail("COMMENT_NOT_FOUND", "No such comment."), 404);
    }

    const ip = c.req.header("cf-connecting-ip");
    const ipHash = ip ? await hashIdentifier(ip, salt) : undefined;
    const now = new Date();
    const accepted = await insertReport(c.env.DB, {
      id: crypto.randomUUID(),
      commentId: id,
      ipHash,
      createdAt: now.toISOString(),
    });
    if (!accepted) {
      return c.json(
        fail(
          "RATE_LIMITED",
          "That is a lot of reports. Please try again later.",
        ),
        429,
      );
    }

    return c.json({ ok: true as const, data: { status: "reported" } }, 202);
  });

  // Reply-notification unsubscribes, registered here so the paths sit with the
  // rest of the comment API rather than in an app of their own.
  registerNotificationRoutes(app);

  return app;
}

/**
 * Tells the moderator that something is waiting.
 *
 * Never throws. The comment is stored before this runs, and a mail failure that
 * turned a stored comment into a 500 would hide it from the author while
 * keeping it in the database — the worst of both.
 */
async function notifyAdmin(
  env: ApiEnv,
  comment: { commentAuthor: string; commentBody: string; postSlug: string },
): Promise<void> {
  if (!env.ADMIN_EMAIL) return;

  try {
    const result = await sendLoggedMail(env, {
      category: "admin_notification",
      message: {
        to: env.ADMIN_EMAIL,
        from: env.MAIL_FROM ?? env.ADMIN_EMAIL,
        subject: `New comment on ${comment.postSlug}`,
        html: adminNotificationTemplate({ ...comment, adminUrl: "/admin" }),
      },
    });
    if (!result.ok) console.error(`Admin notification failed: ${result.error}`);
  } catch {
    console.error("Admin notification failed after comment storage.");
  }
}
