import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encryptEmail } from "../crypto.js";
import type { ApiEnv } from "../env.js";
import { createCommentsApp } from "../routes.js";
import { createTestD1, type TestD1 } from "../test/d1.js";
import { notifyReplyAuthor } from "./send.js";
import { readOptOutToken } from "./tokens.js";

const KEY = btoa(
  String.fromCharCode(...Array.from({ length: 32 }, (_, index) => index + 1)),
);
const endpoint = "https://mail.example.test/send";
let fixture: TestD1;
let calls: Array<{ to: string; html: string; headers: Record<string, string> }>;
let providerStatus: number;

beforeEach(async () => {
  fixture = createTestD1();
  const migrations = new URL("../../../../migrations/", import.meta.url);
  for (const name of readdirSync(migrations)
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    fixture.exec(readFileSync(new URL(name, migrations), "utf8"));
  }
  const address = await encryptEmail("ada@example.test", KEY);
  fixture.sqlite
    .prepare(
      `INSERT INTO comments (id, slug, lang, author_name, author_email_encrypted, body, status, created_at)
    VALUES ('root', 'on-slowness', 'en', 'Ada', ?, 'Root comment', 'approved', '2026-09-01T00:00:00.000Z')`,
    )
    .run(address);
  calls = [];
  providerStatus = 202;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown, init?: RequestInit) => {
      if (String(url) !== endpoint)
        throw new Error("Unexpected external request.");
      calls.push(JSON.parse(String(init?.body)));
      return new Response("", { status: providerStatus });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  fixture.close();
});

function env(overrides: Partial<ApiEnv> = {}): ApiEnv {
  return {
    DB: fixture.DB,
    HASH_SALT: "salt-before",
    EMAIL_ENCRYPTION_KEY: KEY,
    MAIL_PROVIDER: "http",
    MAIL_ENDPOINT: endpoint,
    MAIL_FROM: "Tsukue <comments@example.test>",
    ...overrides,
  };
}
const reply = {
  id: "reply",
  slug: "on-slowness",
  lang: "en",
  parentId: "root",
  authorName: "Angine",
  body: "Thanks for reading.",
};
function links(html: string): string[] {
  return [...html.matchAll(/unsubscribe\?token=([^"&]+)/g)].map((match) =>
    decodeURIComponent(match[1]),
  );
}
async function unsubscribe(token: string, config = env()): Promise<Response> {
  return createCommentsApp().request(
    `/comments/unsubscribe?token=${encodeURIComponent(token)}`,
    { method: "POST" },
    config,
  );
}

describe("reply notification delivery", () => {
  it("notifies the selected child, with independently authorized root-thread and all-mail links", async () => {
    fixture.sqlite
      .prepare(
        `INSERT INTO comments (id, slug, lang, parent_id, author_name, author_email_encrypted, body, status, created_at)
      VALUES ('child', 'on-slowness', 'en', 'root', 'Bea', ?, 'Child comment', 'approved', '2026-09-01T00:00:00.000Z')`,
      )
      .run(await encryptEmail("bea@example.test", KEY));
    await notifyReplyAuthor(env(), { ...reply, recipientCommentId: "child" });
    expect(calls.map((mail) => mail.to)).toEqual(["bea@example.test"]);
    const tokens = links(calls[0].html);
    expect(
      await Promise.all(tokens.map((token) => readOptOutToken(token, KEY))),
    ).toEqual([
      { emailHash: expect.any(String), scope: "thread", threadId: "root" },
      { emailHash: expect.any(String), scope: "all", threadId: "" },
    ]);
    expect(calls[0].headers["List-Unsubscribe-Post"]).toBe(
      "List-Unsubscribe=One-Click",
    );
    expect(calls[0].headers["List-Unsubscribe"]).toContain(
      encodeURIComponent(tokens[1]),
    );
  });

  it("a thread opt-out suppresses sibling branches but not another thread", async () => {
    await notifyReplyAuthor(env(), reply);
    expect((await unsubscribe(links(calls[0].html)[0])).status).toBe(200);
    fixture.sqlite
      .prepare(
        `INSERT INTO comments (id, slug, lang, parent_id, author_name, author_email_encrypted, body, status, created_at)
      SELECT 'sibling', slug, lang, 'root', author_name, author_email_encrypted, 'Sibling', status, created_at FROM comments WHERE id='root'`,
      )
      .run();
    await notifyReplyAuthor(env(), { ...reply, recipientCommentId: "sibling" });
    expect(calls).toHaveLength(1);
    fixture.sqlite
      .prepare(
        `INSERT INTO comments (id, slug, lang, author_name, author_email_encrypted, body, status, created_at)
      SELECT 'other-root', slug, lang, author_name, author_email_encrypted, 'Other thread', status, created_at FROM comments WHERE id='root'`,
      )
      .run();
    await notifyReplyAuthor(env(), { ...reply, parentId: "other-root" });
    expect(calls.map((mail) => mail.to)).toEqual([
      "ada@example.test",
      "ada@example.test",
    ]);
  });

  it("all-mail consent survives HASH_SALT rotation without suppressing another reader", async () => {
    await notifyReplyAuthor(env(), reply);
    const rotated = env({ HASH_SALT: "salt-after" });
    expect((await unsubscribe(links(calls[0].html)[1], rotated)).status).toBe(
      200,
    );
    await notifyReplyAuthor(rotated, reply);
    expect(calls).toHaveLength(1);
    fixture.sqlite
      .prepare("UPDATE comments SET author_email_encrypted = ? WHERE id='root'")
      .run(await encryptEmail("other@example.test", KEY));
    await notifyReplyAuthor(rotated, reply);
    expect(calls.map((mail) => mail.to)).toEqual([
      "ada@example.test",
      "other@example.test",
    ]);
  });

  it("unresolved legacy consent keeps delivery closed", async () => {
    fixture.exec(
      "INSERT INTO comment_notification_optouts_legacy VALUES ('unrecoverable', 'all', '', '2026-09-01')",
    );
    await notifyReplyAuthor(env(), reply);
    expect(calls).toEqual([]);
    expect(
      fixture.sqlite
        .prepare(
          "SELECT COUNT(*) AS count FROM comment_notification_optouts_legacy",
        )
        .get(),
    ).toEqual({ count: 1 });
  });

  it("does not email an admin, an addressless reader, or a reply with no recipient", async () => {
    fixture.exec("UPDATE comments SET author_is_admin=1 WHERE id='root'");
    await notifyReplyAuthor(env(), reply);
    fixture.exec(
      "UPDATE comments SET author_is_admin=0, author_email_encrypted=NULL WHERE id='root'",
    );
    await notifyReplyAuthor(env(), reply);
    await notifyReplyAuthor(env(), { ...reply, parentId: undefined });
    expect(calls).toEqual([]);
  });

  it("records a failed provider attempt without changing the published reply outcome", async () => {
    providerStatus = 500;
    await notifyReplyAuthor(env(), reply);
    expect(calls.map((mail) => mail.to)).toEqual(["ada@example.test"]);
    expect(
      fixture.sqlite
        .prepare("SELECT category, status FROM mail_send_log")
        .all(),
    ).toEqual([{ category: "comment_reply", status: "failure" }]);
  });
});
