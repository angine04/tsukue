import type { D1Database, D1Result } from "../env.js";
import type { OptOut } from "./tokens.js";

export interface LegacyOptOutRow {
  email_hash: string;
  scope: string;
  thread_id: string;
  created_at: string;
}

export interface LegacyOptOutCursor {
  emailHash: string;
  scope: string;
  threadId: string;
}

/** Bounded primary-key paging includes unresolved rows so operators can advance past them. */
export async function listLegacyOptOuts(
  db: D1Database,
  cursor: LegacyOptOutCursor | null,
  limit: number,
): Promise<D1Result<LegacyOptOutRow>> {
  const statement = db.prepare(
    `SELECT email_hash, scope, thread_id, created_at
     FROM comment_notification_optouts_legacy
     WHERE ? IS NULL
        OR email_hash > ?
        OR (email_hash = ? AND scope > ?)
        OR (email_hash = ? AND scope = ? AND thread_id > ?)
     ORDER BY email_hash, scope, thread_id
     LIMIT ?`,
  );
  return statement
    .bind(
      cursor ? 1 : null,
      cursor?.emailHash ?? "",
      cursor?.emailHash ?? "",
      cursor?.scope ?? "",
      cursor?.emailHash ?? "",
      cursor?.scope ?? "",
      cursor?.threadId ?? "",
      limit,
    )
    .all<LegacyOptOutRow>();
}

/** Finds encrypted copies associated with the old hash without returning addresses. */
export async function findLegacyEncryptedAddresses(
  db: D1Database,
  emailHash: string,
): Promise<string[]> {
  const result = await db
    .prepare(
      `SELECT author_email_encrypted AS email_encrypted
       FROM comments
       WHERE author_email_hash = ? AND author_email_encrypted IS NOT NULL
       UNION
       SELECT email_encrypted FROM newsletter_subscribers WHERE email_hash = ?
       UNION
       SELECT email_encrypted FROM mail_send_log
       WHERE email_hash = ? AND email_encrypted IS NOT NULL
       LIMIT 20`,
    )
    .bind(emailHash, emailHash, emailHash)
    .all<{ email_encrypted: string }>();
  return result.results.map((row) => row.email_encrypted);
}

/** Leaves legacy consent in place unless its stable replacement was recorded. */
export async function insertMigratedOptOut(
  db: D1Database,
  optOut: OptOut & { createdAt: string },
): Promise<boolean> {
  const result = await db
    .prepare(
      `INSERT OR IGNORE INTO comment_notification_optouts
         (email_hash, scope, thread_id, created_at)
       VALUES (?, ?, ?, ?)`,
    )
    .bind(optOut.emailHash, optOut.scope, optOut.threadId, optOut.createdAt)
    .run();
  return result.success;
}

export async function deleteLegacyOptOut(
  db: D1Database,
  optOut: Pick<LegacyOptOutRow, "email_hash" | "scope" | "thread_id">,
): Promise<boolean> {
  const result = await db
    .prepare(
      `DELETE FROM comment_notification_optouts_legacy
       WHERE email_hash = ? AND scope = ? AND thread_id = ?`,
    )
    .bind(optOut.email_hash, optOut.scope, optOut.thread_id)
    .run();
  return result.success;
}
/**
 * Whether this address has asked to stop hearing about this thread, or about
 * all of them.
 *
 * One query rather than two, because the caller only ever wants the answer to
 * "should this person be written to?" — and the two scopes are one question
 * with two answers, not two decisions.
 */
export async function isOptedOut(
  db: D1Database,
  optOut: Pick<OptOut, "emailHash" | "threadId">,
): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 AS opted_out FROM comment_notification_optouts
       WHERE email_hash = ?
         AND (scope = 'all' OR (scope = 'thread' AND thread_id = ?))
       LIMIT 1`,
    )
    .bind(optOut.emailHash, optOut.threadId)
    .first<{ opted_out: number }>();
  return row !== null;
}

/** Any legacy consent still awaiting migration keeps notification delivery disabled. */
export async function hasLegacyOptOuts(db: D1Database): Promise<boolean> {
  const row = await db
    .prepare(
      "SELECT 1 AS opted_out FROM comment_notification_optouts_legacy LIMIT 1",
    )
    .first<{ opted_out: number }>();
  return row !== null;
}

/** Preserve a legacy link's decision for recovery through retained encrypted addresses. */
export async function recordLegacyOptOut(
  db: D1Database,
  optOut: OptOut & { createdAt: string },
): Promise<void> {
  await db
    .prepare(
      `INSERT OR IGNORE INTO comment_notification_optouts_legacy
         (email_hash, scope, thread_id, created_at)
       VALUES (?, ?, ?, ?)`,
    )
    .bind(optOut.emailHash, optOut.scope, optOut.threadId, optOut.createdAt)
    .run();
}

/**
 * Records one decision.
 *
 * `INSERT OR IGNORE` rather than a plain insert: the same link can be followed
 * twice, and a second click — or a mail provider retrying its one-click POST —
 * is not an error.
 */
export async function recordOptOut(
  db: D1Database,
  optOut: OptOut & { createdAt: string },
): Promise<void> {
  await db
    .prepare(
      `INSERT OR IGNORE INTO comment_notification_optouts
         (email_hash, scope, thread_id, created_at)
       VALUES (?, ?, ?, ?)`,
    )
    .bind(optOut.emailHash, optOut.scope, optOut.threadId, optOut.createdAt)
    .run();
}
