import { Hono } from "hono";
import { commentResultPath } from "@tsukue/config";
import { CommentNotificationTokenQuerySchema } from "@tsukue/schemas";
import type { ApiEnv } from "../env.js";
import { recordLegacyOptOut, recordOptOut } from "./store.js";
import { readLegacyOptOutToken, readOptOutToken } from "./tokens.js";

/** Both scopes are recorded the same way; only the token differs. */
async function record(
  env: ApiEnv,
  token: string,
): Promise<{ ok: true } | { ok: false }> {
  const encryptionKey = env.EMAIL_ENCRYPTION_KEY;
  if (!token) return { ok: false };

  if (encryptionKey) {
    const optOut = await readOptOutToken(token, encryptionKey);
    if (optOut) {
      await recordOptOut(env.DB, {
        ...optOut,
        createdAt: new Date().toISOString(),
      });
      return { ok: true };
    }
  }

  // Legacy tokens still need their signing salt. Stored legacy decisions can
  // later be joined to retained encrypted addresses by the admin migration.
  const salt = env.HASH_SALT;
  if (!salt) return { ok: false };
  const legacyOptOut = await readLegacyOptOutToken(token, salt);
  if (!legacyOptOut) return { ok: false };
  await recordLegacyOptOut(env.DB, {
    ...legacyOptOut,
    createdAt: new Date().toISOString(),
  });
  return { ok: true };
}
/**
 * The two ways out of reply notifications (AGENTS 15.5).
 *
 * Registered onto the comment app so the paths sit with the rest of the comment
 * API — `/api/comments/unsubscribe` — and both scopes travel as a signed token
 * rather than as parameters, so neither the link nor the reply can be edited
 * into unsubscribing somebody else.
 */
export function registerNotificationRoutes(
  app: Hono<{ Bindings: ApiEnv }>,
): void {
  app.get("/comments/unsubscribe", async (c) => {
    const parsed = CommentNotificationTokenQuerySchema.safeParse({
      token: c.req.query("token"),
    });
    const result = await record(c.env, parsed.success ? parsed.data.token : "");
    return c.redirect(
      commentResultPath(result.ok ? "unsubscribed" : "invalid"),
      302,
    );
  });

  /**
   * One-click unsubscribe (RFC 8058), which is what `List-Unsubscribe-Post`
   * promises a mailbox provider. It arrives cross-origin with no user present,
   * so it cannot ask for a challenge or check an origin — the signature is the
   * whole of the authority.
   */
  app.post("/comments/unsubscribe", async (c) => {
    const parsed = CommentNotificationTokenQuerySchema.safeParse({
      token: c.req.query("token"),
    });
    const result = await record(c.env, parsed.success ? parsed.data.token : "");
    if (!result.ok) {
      return c.json(
        {
          ok: false as const,
          error: {
            code: "INVALID_REQUEST",
            message: "That unsubscribe link is no longer valid.",
          },
        },
        404,
      );
    }

    // A repeat is a no-op rather than an error: providers retry.
    return c.json({ ok: true as const, data: { status: "unsubscribed" } });
  });
}
