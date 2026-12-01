import type { D1Database } from "../env.js";
import type { SubscriberStatus } from "@tsukue/types";

/** A row as stored. Columns are snake_case; the API never returns this shape. */
export interface SubscriberRow {
  id: string;
  email_encrypted: string;
  email_hash: string;
  status: string;
  confirm_token: string | null;
  unsubscribe_token: string;
  created_at: string;
  confirmed_at: string | null;
  unsubscribed_at: string | null;
}

export interface NewSubscriber {
  id: string;
  emailHash: string;
  emailEncrypted: string;
  confirmToken: string;
  unsubscribeToken: string;
  createdAt: string;
}

const READ_COLUMNS = `id, email_encrypted, email_hash, status, confirm_token,
  unsubscribe_token, created_at, confirmed_at, unsubscribed_at`;

/**
 * Atomically creates a pending subscriber or admits a permitted repeat request.
 *
 * The conflict predicate admits terminal rows for resubscription and pending
 * rows after the cooldown. Active rows and recent pending rows remain untouched,
 * so a concurrent request cannot replace a fresh confirmation token. The old
 * unsubscribe token remains valid across resubscriptions.
 */
export async function admitPendingSubscriber(
  db: D1Database,
  subscriber: NewSubscriber,
  cooldownMinutes: number,
): Promise<boolean> {
  const result = await db
    .prepare(
      `INSERT INTO newsletter_subscribers
         (id, email_encrypted, email_hash, status, confirm_token, unsubscribe_token, created_at)
       VALUES (?, ?, ?, 'pending', ?, ?, ?)
       ON CONFLICT(email_hash) DO UPDATE SET
         email_encrypted = excluded.email_encrypted,
         status = 'pending',
         confirm_token = excluded.confirm_token,
         created_at = excluded.created_at,
         confirmed_at = NULL,
         unsubscribed_at = NULL
       WHERE newsletter_subscribers.status IN ('unsubscribed', 'bounced', 'complained')
          OR (newsletter_subscribers.status = 'pending'
              AND julianday(newsletter_subscribers.created_at) <= julianday(excluded.created_at, ?))
       RETURNING id`,
    )
    .bind(
      subscriber.id,
      subscriber.emailEncrypted,
      subscriber.emailHash,
      subscriber.confirmToken,
      subscriber.unsubscribeToken,
      subscriber.createdAt,
      `-${cooldownMinutes} minutes`,
    )
    .all<{ id: string }>();
  return result.results.length === 1;
}

async function firstBy(
  db: D1Database,
  column: string,
  value: string,
): Promise<SubscriberRow | null> {
  const row = await db
    .prepare(
      `SELECT ${READ_COLUMNS} FROM newsletter_subscribers WHERE ${column} = ?`,
    )
    .bind(value)
    .first<SubscriberRow>();
  return row ?? null;
}

export function getSubscriberByConfirmToken(
  db: D1Database,
  token: string,
): Promise<SubscriberRow | null> {
  return firstBy(db, "confirm_token", token);
}

export function getSubscriberByUnsubscribeToken(
  db: D1Database,
  token: string,
): Promise<SubscriberRow | null> {
  return firstBy(db, "unsubscribe_token", token);
}
export async function getActiveSubscriberById(
  db: D1Database,
  id: string,
): Promise<SubscriberRow | null> {
  const row = await db
    .prepare(
      `SELECT ${READ_COLUMNS} FROM newsletter_subscribers
       WHERE id = ? AND status = 'active'`,
    )
    .bind(id)
    .first<SubscriberRow>();
  return row ?? null;
}

export async function confirmSubscriber(
  db: D1Database,
  input: { id: string; token: string; confirmedAt: string },
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE newsletter_subscribers
       SET status = 'active', confirmed_at = ?
       WHERE id = ? AND status = 'pending' AND confirm_token = ?
       RETURNING id`,
    )
    .bind(input.confirmedAt, input.id, input.token)
    .all<{ id: string }>();
  return result.results.length === 1;
}

export async function unsubscribeSubscriber(
  db: D1Database,
  input: { id: string; unsubscribedAt: string },
): Promise<void> {
  await db
    .prepare(
      `UPDATE newsletter_subscribers
       SET status = 'unsubscribed', unsubscribed_at = ?
       WHERE id = ?`,
    )
    .bind(input.unsubscribedAt, input.id)
    .run();
}

export async function listSubscribersByStatus(
  db: D1Database,
  input: { status: SubscriberStatus; limit?: number },
): Promise<SubscriberRow[]> {
  const { results } = await db
    .prepare(
      `SELECT ${READ_COLUMNS} FROM newsletter_subscribers
       WHERE status = ? ORDER BY created_at DESC LIMIT ?`,
    )
    .bind(input.status, input.limit ?? 100)
    .all<SubscriberRow>();
  return results;
}

export async function countSubscribersByStatus(
  db: D1Database,
): Promise<Record<string, number>> {
  const { results } = await db
    .prepare(
      "SELECT status, COUNT(*) AS count FROM newsletter_subscribers GROUP BY status",
    )
    .all<{ status: string; count: number }>();

  const counts: Record<string, number> = {};
  for (const row of results) counts[row.status] = row.count;
  return counts;
}
