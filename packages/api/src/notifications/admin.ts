import { z } from "zod";
import type { AdminApp } from "../admin/routes.js";
import type { D1Database } from "../env.js";
import { decryptEmail, hashNotificationEmail } from "../crypto.js";
import { insertAuditEntry } from "../store.js";
import type { OptOut } from "./tokens.js";
import {
  deleteLegacyOptOut,
  findLegacyEncryptedAddresses,
  insertMigratedOptOut,
  listLegacyOptOuts,
  type LegacyOptOutCursor,
  type LegacyOptOutRow,
} from "./store.js";

const MigrationRequestSchema = z
  .object({
    limit: z.number().int().min(1).max(10).default(10),
    cursor: z.string().max(1024).optional(),
  })
  .strict();

function encodeCursor(row: LegacyOptOutRow): string {
  const bytes = new TextEncoder().encode(
    JSON.stringify([row.email_hash, row.scope, row.thread_id]),
  );
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function decodeCursor(value: string): LegacyOptOutCursor | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
    const bytes = Uint8Array.from(decoded, (character) =>
      character.charCodeAt(0),
    );
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(parsed) || parsed.length !== 3) return null;
    const [emailHash, scope, threadId] = parsed;
    if (typeof emailHash !== "string" || emailHash.length > 128) {
      return null;
    }
    if (typeof scope !== "string" || scope.length > 32) return null;
    if (typeof threadId !== "string" || threadId.length > 256) return null;
    return { emailHash, scope, threadId };
  } catch {
    return null;
  }
}

export interface LegacyOptOutMigrationResult {
  processed: number;
  migrated: number;
  unresolved: number;
  nextCursor: string | null;
}

export async function migrateLegacyOptOuts(
  db: D1Database,
  encryptionKey: string,
  cursor: LegacyOptOutCursor | null,
  requestedLimit: number,
): Promise<LegacyOptOutMigrationResult> {
  const limit = Number.isFinite(requestedLimit)
    ? Math.min(Math.max(Math.floor(requestedLimit), 1), 10)
    : 10;
  const page = await listLegacyOptOuts(db, cursor, limit + 1);
  const hasMore = page.results.length > limit;
  const rows = page.results.slice(0, limit);
  let migrated = 0;
  let unresolved = 0;

  for (const row of rows) {
    if (row.scope !== "all" && row.scope !== "thread") {
      unresolved += 1;
      continue;
    }
    try {
      const encryptedAddresses = await findLegacyEncryptedAddresses(
        db,
        row.email_hash,
      );
      let email: string | null = null;
      for (const encryptedAddress of encryptedAddresses) {
        try {
          email = await decryptEmail(encryptedAddress, encryptionKey);
          if (email.trim()) break;
          email = null;
        } catch {
          // Another retained encrypted copy may still be readable.
        }
      }
      if (!email) {
        unresolved += 1;
        continue;
      }

      const stableOptOut: OptOut & { createdAt: string } = {
        emailHash: await hashNotificationEmail(email, encryptionKey),
        scope: row.scope,
        threadId: row.thread_id,
        createdAt: row.created_at,
      };
      if (!(await insertMigratedOptOut(db, stableOptOut))) {
        unresolved += 1;
        continue;
      }
      if (!(await deleteLegacyOptOut(db, row))) {
        unresolved += 1;
        continue;
      }
      migrated += 1;
    } catch {
      // Keep this legacy row so global suppression remains active.
      unresolved += 1;
    }
  }

  return {
    processed: rows.length,
    migrated,
    unresolved,
    nextCursor:
      hasMore && rows.length > 0 ? encodeCursor(rows[rows.length - 1]) : null,
  };
}

/** Registers the bounded recovery path on the authenticated admin application. */
export function registerNotificationAdminRoutes(app: AdminApp): void {
  app.post("/admin/notifications/migrate-optouts", async (c) => {
    let payload: unknown;
    try {
      payload = await c.req.json();
    } catch {
      return c.json(
        {
          ok: false as const,
          error: {
            code: "INVALID_REQUEST",
            message: "Expected a JSON request.",
          },
        },
        400,
      );
    }

    const parsed = MigrationRequestSchema.safeParse(payload);
    if (!parsed.success) {
      return c.json(
        {
          ok: false as const,
          error: {
            code: "INVALID_REQUEST",
            message: "Invalid migration page.",
          },
        },
        400,
      );
    }

    const encryptionKey = c.env.EMAIL_ENCRYPTION_KEY;
    if (!encryptionKey) {
      return c.json(
        {
          ok: false as const,
          error: {
            code: "MIGRATION_UNAVAILABLE",
            message: "The address encryption key is not configured.",
          },
        },
        503,
      );
    }

    const cursor =
      parsed.data.cursor === undefined
        ? null
        : decodeCursor(parsed.data.cursor);
    if (parsed.data.cursor !== undefined && !cursor) {
      return c.json(
        {
          ok: false as const,
          error: {
            code: "INVALID_REQUEST",
            message: "Invalid migration cursor.",
          },
        },
        400,
      );
    }

    try {
      const data = await migrateLegacyOptOuts(
        c.env.DB,
        encryptionKey,
        cursor,
        parsed.data.limit,
      );
      if (data.migrated > 0) {
        await insertAuditEntry(c.env.DB, {
          id: crypto.randomUUID(),
          action: "notifications.migrate_optouts",
          entityType: "notification_consent",
          entityId: crypto.randomUUID(),
          actor: c.get("actor"),
          details: JSON.stringify({
            processed: data.processed,
            migrated: data.migrated,
            unresolved: data.unresolved,
          }),
          createdAt: new Date().toISOString(),
        });
      }
      return c.json({ ok: true as const, data });
    } catch {
      return c.json(
        {
          ok: false as const,
          error: {
            code: "MIGRATION_FAILED",
            message: "The migration page could not be completed.",
          },
        },
        500,
      );
    }
  });
}
