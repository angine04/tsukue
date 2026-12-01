import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { encryptEmail, hashEmail, hashNotificationEmail } from "../crypto.js";
import { createAdminApp } from "../admin/routes.js";
import { createTestD1, type TestD1 } from "../test/d1.js";

const KEY = btoa(
  String.fromCharCode(...Array.from({ length: 32 }, (_, index) => index + 1)),
);
const NOW = "2026-09-01T00:00:00.000Z";
let fixture: TestD1;
let nextId: number;
beforeEach(() => {
  fixture = createTestD1();
  nextId = 0;
  const migrations = new URL("../../../../migrations/", import.meta.url);
  for (const name of readdirSync(migrations)
    .filter((name) => name.endsWith(".sql"))
    .sort())
    fixture.exec(readFileSync(new URL(name, migrations), "utf8"));
});
afterEach(() => fixture.close());

async function seed(
  email: string,
  source: "comments" | "newsletter" | "mail",
  scope = "all",
  threadId = "",
  hash?: string,
) {
  const oldHash = hash ?? (await hashEmail(email, "lost-old-salt"));
  const encrypted = await encryptEmail(email, KEY);
  const id = `retained-${nextId++}`;
  if (source === "comments") {
    fixture.sqlite
      .prepare(
        `INSERT INTO comments (id, slug, author_name, author_email_hash, author_email_encrypted, body, status, created_at)
      VALUES (?, 'essay', 'Reader', ?, ?, 'Body', 'approved', ?)`,
      )
      .run(id, oldHash, encrypted, NOW);
  } else if (source === "newsletter") {
    fixture.sqlite
      .prepare(
        `INSERT INTO newsletter_subscribers (id, email_hash, email_encrypted, status, unsubscribe_token, created_at)
      VALUES (?, ?, ?, 'active', ?, ?)`,
      )
      .run(id, oldHash, encrypted, id, NOW);
  } else {
    fixture.sqlite
      .prepare(
        `INSERT INTO mail_send_log (id, category, provider, email_hash, email_encrypted, status, created_at)
      VALUES (?, 'comment_reply', 'http', ?, ?, 'success', ?)`,
      )
      .run(id, oldHash, encrypted, NOW);
  }
  fixture.sqlite
    .prepare(
      "INSERT INTO comment_notification_optouts_legacy VALUES (?, ?, ?, ?)",
    )
    .run(oldHash, scope, threadId, NOW);
  return oldHash;
}
function migrate(body: Record<string, unknown>, key: string | null = KEY) {
  return createAdminApp().request(
    "/admin/notifications/migrate-optouts",
    {
      method: "POST",
      headers: {
        authorization: "Bearer local-test",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    },
    {
      DB: fixture.DB,
      ADMIN_TOKEN: "local-test",
      EMAIL_ENCRYPTION_KEY: key ?? undefined,
      HASH_SALT: "rotated-salt",
    },
  );
}
function decisions(legacy = false) {
  const table = legacy
    ? "comment_notification_optouts_legacy"
    : "comment_notification_optouts";
  return fixture.sqlite
    .prepare(
      `SELECT email_hash, scope, thread_id, created_at FROM ${table} ORDER BY email_hash, scope, thread_id`,
    )
    .all();
}

describe("legacy notification consent recovery", () => {
  it("preserves scope and records an audit entry without returning plaintext addresses", async () => {
    const email = "reader@example.test";
    await seed(email, "comments", "thread", "root");
    const response = await migrate({ limit: 1 });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      ok: true,
      data: { processed: 1, migrated: 1, unresolved: 0, nextCursor: null },
    });
    expect(JSON.stringify(body)).not.toContain(email);
    expect(decisions()).toEqual([
      {
        email_hash: await hashNotificationEmail(email, KEY),
        scope: "thread",
        thread_id: "root",
        created_at: NOW,
      },
    ]);
    expect(decisions(true)).toEqual([]);
    expect(
      fixture.sqlite.prepare("SELECT action FROM admin_audit_log").all(),
    ).toEqual([{ action: "notifications.migrate_optouts" }]);
  });

  it("recovers each retained encrypted source even without the original HASH_SALT", async () => {
    const entries = [
      {
        email: "comment@example.test",
        source: "comments",
        scope: "thread",
        threadId: "root-1",
      },
      {
        email: "newsletter@example.test",
        source: "newsletter",
        scope: "all",
        threadId: "",
      },
      {
        email: "log@example.test",
        source: "mail",
        scope: "thread",
        threadId: "root-2",
      },
    ] as const;
    for (const entry of entries)
      await seed(entry.email, entry.source, entry.scope, entry.threadId);
    const response = await migrate({});
    expect(await response.json()).toMatchObject({
      data: { processed: 3, migrated: 3, unresolved: 0 },
    });
    const expected = await Promise.all(
      entries.map(async (entry) => ({
        email_hash: await hashNotificationEmail(entry.email, KEY),
        scope: entry.scope,
        thread_id: entry.threadId,
        created_at: NOW,
      })),
    );
    expected.sort((left, right) =>
      left.email_hash.localeCompare(right.email_hash),
    );
    expect(decisions()).toEqual(expected);
    expect(decisions(true)).toEqual([]);
  });

  it("pages past an unresolved row without discarding its suppression", async () => {
    fixture.sqlite
      .prepare(
        "INSERT INTO comment_notification_optouts_legacy VALUES (?, 'all', '', ?)",
      )
      .run("a".repeat(64), NOW);
    await seed(
      "recoverable@example.test",
      "comments",
      "all",
      "",
      "b".repeat(64),
    );
    const first = await (await migrate({ limit: 1 })).json();
    expect(first.data).toMatchObject({
      processed: 1,
      migrated: 0,
      unresolved: 1,
    });
    expect(first.data.nextCursor).toBeTypeOf("string");
    const second = await (
      await migrate({ limit: 1, cursor: first.data.nextCursor })
    ).json();
    expect(second.data).toEqual({
      processed: 1,
      migrated: 1,
      unresolved: 0,
      nextCursor: null,
    });
    expect(decisions(true)).toEqual([
      {
        email_hash: "a".repeat(64),
        scope: "all",
        thread_id: "",
        created_at: NOW,
      },
    ]);
    expect(decisions()).toEqual([
      {
        email_hash: await hashNotificationEmail(
          "recoverable@example.test",
          KEY,
        ),
        scope: "all",
        thread_id: "",
        created_at: NOW,
      },
    ]);
  });

  it("does not delete consent when stable insertion fails", async () => {
    await seed("reader@example.test", "comments");
    const before = decisions(true);
    fixture.exec(
      "CREATE TRIGGER fail_stable BEFORE INSERT ON comment_notification_optouts BEGIN SELECT RAISE(ABORT, 'simulated insertion failure'); END",
    );
    const response = await migrate({});
    expect(await response.json()).toMatchObject({
      data: { migrated: 0, unresolved: 1 },
    });
    expect(decisions()).toEqual([]);
    expect(decisions(true)).toEqual(before);
  });

  it("retains both copies after a failed delete and safely completes on retry", async () => {
    await seed("reader@example.test", "comments");
    const before = decisions(true);
    fixture.exec(
      "CREATE TRIGGER fail_legacy_delete BEFORE DELETE ON comment_notification_optouts_legacy BEGIN SELECT RAISE(ABORT, 'simulated deletion failure'); END",
    );
    expect(await (await migrate({})).json()).toMatchObject({
      data: { migrated: 0, unresolved: 1 },
    });
    expect(decisions(true)).toEqual(before);
    const stable = decisions();
    expect(stable).toEqual([
      {
        email_hash: await hashNotificationEmail("reader@example.test", KEY),
        scope: "all",
        thread_id: "",
        created_at: NOW,
      },
    ]);
    fixture.exec("DROP TRIGGER fail_legacy_delete");
    expect(await (await migrate({})).json()).toMatchObject({
      data: { migrated: 1, unresolved: 0 },
    });
    expect(decisions()).toEqual(stable);
    expect(decisions(true)).toEqual([]);
  });

  it("refuses invalid paging or a missing key without changing stored consent", async () => {
    await seed("reader@example.test", "comments");
    const before = decisions(true);
    for (const body of [{ cursor: "invalid!" }, { limit: 0 }, { limit: 11 }])
      expect((await migrate(body)).status).toBe(400);
    expect((await migrate({}, null)).status).toBe(503);
    expect(decisions(true)).toEqual(before);
    expect(decisions()).toEqual([]);
  });
});
