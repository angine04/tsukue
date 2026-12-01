import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ApiEnv } from "../env.js";
import { createCommentsApp } from "../routes.js";
import { signPayload } from "../crypto.js";
import { createTestD1, type TestD1 } from "../test/d1.js";
import { optOutToken } from "./tokens.js";

const KEY = btoa(
  String.fromCharCode(...Array.from({ length: 32 }, (_, index) => index + 1)),
);
const SALT = "old-salt";
let fixture: TestD1;
beforeEach(() => {
  fixture = createTestD1();
  const migrations = new URL("../../../../migrations/", import.meta.url);
  for (const name of readdirSync(migrations)
    .filter((name) => name.endsWith(".sql"))
    .sort())
    fixture.exec(readFileSync(new URL(name, migrations), "utf8"));
});
afterEach(() => fixture.close());
function env(overrides: Partial<ApiEnv> = {}): ApiEnv {
  return {
    DB: fixture.DB,
    HASH_SALT: SALT,
    EMAIL_ENCRYPTION_KEY: KEY,
    ...overrides,
  };
}
function request(token: string, method = "GET", config = env()) {
  return createCommentsApp().request(
    `/comments/unsubscribe?token=${encodeURIComponent(token)}`,
    { method },
    config,
  );
}
function decisions(legacy = false) {
  const table = legacy
    ? "comment_notification_optouts_legacy"
    : "comment_notification_optouts";
  return fixture.sqlite
    .prepare(`SELECT email_hash, scope, thread_id FROM ${table}`)
    .all();
}

describe("comment notification unsubscribe", () => {
  it("records the signed thread decision even after HASH_SALT rotation", async () => {
    const token = await optOutToken(
      { emailHash: "reader-hash", scope: "thread", threadId: "root" },
      KEY,
    );
    const response = await request(
      token,
      "GET",
      env({ HASH_SALT: "new-salt" }),
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/comments/unsubscribed");
    expect(decisions()).toEqual([
      { email_hash: "reader-hash", scope: "thread", thread_id: "root" },
    ]);
  });

  it("accepts mailbox-provider one-click retries without duplicating all-mail consent", async () => {
    const token = await optOutToken(
      { emailHash: "reader-hash", scope: "all", threadId: "" },
      KEY,
    );
    const responses = await Promise.all([
      request(token, "POST"),
      request(token, "POST"),
    ]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(decisions()).toEqual([
      { email_hash: "reader-hash", scope: "all", thread_id: "" },
    ]);
  });

  it("preserves an old signed link in legacy storage until its identity can be recovered", async () => {
    const response = await request(await signPayload("old-hash|all|", SALT));
    expect(response.headers.get("location")).toBe("/comments/unsubscribed");
    expect(decisions()).toEqual([]);
    expect(decisions(true)).toEqual([
      { email_hash: "old-hash", scope: "all", thread_id: "" },
    ]);
  });

  it("does not record forged or overlong tokens", async () => {
    const valid = await optOutToken(
      { emailHash: "reader-hash", scope: "all", threadId: "" },
      KEY,
    );
    for (const token of [`${valid}tampered`, "x".repeat(257)]) {
      expect((await request(token)).headers.get("location")).toBe(
        "/comments/invalid",
      );
      expect((await request(token, "POST")).status).toBe(404);
    }
    expect(decisions()).toEqual([]);
    expect(decisions(true)).toEqual([]);
  });

  it("cannot accept a new link without its encryption-derived signing key", async () => {
    const token = await optOutToken(
      { emailHash: "reader-hash", scope: "all", threadId: "" },
      KEY,
    );
    const response = await request(
      token,
      "GET",
      env({ EMAIL_ENCRYPTION_KEY: undefined }),
    );
    expect(response.headers.get("location")).toBe("/comments/invalid");
    expect(decisions()).toEqual([]);
    expect(decisions(true)).toEqual([]);
  });
});
