import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiEnv, D1Database } from "./env.js";
import { createCommentsApp } from "./routes.js";
import { createTestD1, type TestD1 } from "./test/d1.js";

const schemaMigrations = [
  "0001_comments.sql",
  "0004_comment_submission_indexes.sql",
  "0005_comment_author_flag.sql",
  "0007_comment_reports.sql",
  "0009_comment_admission_limits.sql",
];

function migratedDatabase(): TestD1 {
  const testDb = createTestD1();
  for (const migration of schemaMigrations) {
    testDb.exec(
      readFileSync(
        new URL(`../../../migrations/${migration}`, import.meta.url),
        "utf8",
      ),
    );
  }
  return testDb;
}

const env = (DB: D1Database): ApiEnv => ({
  DB,
  HASH_SALT: "sqlite-admission-test-salt",
  TURNSTILE_SECRET: "sqlite-admission-test-secret",
});

function commentRequest(db: D1Database, input: Record<string, unknown>) {
  return createCommentsApp().request(
    "/comments",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": "203.0.113.41",
      },
      body: JSON.stringify({
        slug: "on-slowness",
        lang: "en",
        authorName: "Ada",
        body: "A distinct comment for SQLite admission.",
        turnstileToken: "test-token",
        ...input,
      }),
    },
    env(db),
  );
}

function reportRequest(db: D1Database, id: string) {
  return createCommentsApp().request(
    `/comments/${id}/report`,
    { method: "POST", headers: { "cf-connecting-ip": "203.0.113.41" } },
    env(db),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SQLite comment admission triggers", () => {
  it("caps concurrent same-IP comments at five", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ success: true }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    );
    const { sqlite, DB: db, close } = migratedDatabase();

    try {
      const responses = await Promise.all(
        Array.from({ length: 6 }, (_, index) =>
          commentRequest(db, { body: `Comment number ${index}.` }),
        ),
      );
      const stored = sqlite
        .prepare("SELECT COUNT(*) AS count FROM comments")
        .get() as { count: number };

      expect(
        responses.filter((response) => response.status === 201),
      ).toHaveLength(5);
      expect(
        responses.filter((response) => response.status === 429),
      ).toHaveLength(1);
      expect(stored.count).toBe(5);
    } finally {
      close();
    }
  });

  it("admits only one concurrent copy of a duplicate comment in the same language", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ success: true }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    );
    const { sqlite, DB: db, close } = migratedDatabase();

    try {
      const responses = await Promise.all(
        Array.from({ length: 6 }, () =>
          commentRequest(db, { body: "The same concurrent comment." }),
        ),
      );
      const stored = sqlite
        .prepare("SELECT COUNT(*) AS count FROM comments")
        .get() as { count: number };

      expect(
        responses.filter((response) => response.status === 201),
      ).toHaveLength(1);
      expect(
        responses.filter((response) => response.status === 409),
      ).toHaveLength(5);
      expect(stored.count).toBe(1);
    } finally {
      close();
    }
  });

  it("treats equal comment text in different languages as distinct", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ success: true }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    );
    const { sqlite, DB: db, close } = migratedDatabase();

    try {
      const responses = await Promise.all([
        commentRequest(db, { lang: "en", body: "Same text, English." }),
        commentRequest(db, { lang: "zh-Hans", body: "Same text, English." }),
      ]);
      const stored = sqlite
        .prepare("SELECT COUNT(*) AS count FROM comments")
        .get() as { count: number };

      expect(responses.map((response) => response.status)).toEqual([201, 201]);
      expect(stored.count).toBe(2);
    } finally {
      close();
    }
  });

  it("caps distinct reports at ten but keeps a repeat report idempotent at the cap", async () => {
    const { sqlite, DB: db, close } = migratedDatabase();
    const commentIds = Array.from({ length: 11 }, () => crypto.randomUUID());
    const seed = sqlite.prepare(
      `INSERT INTO comments (id, slug, author_name, body, status, created_at)
       VALUES (?, 'on-slowness', 'Ada', ?, 'approved', ?)`,
    );
    for (const id of commentIds) {
      seed.run(id, `Seed ${id}`, new Date().toISOString());
    }

    try {
      const responses = await Promise.all(
        commentIds.map((id) => reportRequest(db, id)),
      );
      const acceptedIndex = responses.findIndex(
        (response) => response.status === 202,
      );
      const repeated = await reportRequest(db, commentIds[acceptedIndex]);
      const stored = sqlite
        .prepare("SELECT COUNT(*) AS count FROM comment_reports")
        .get() as { count: number };

      expect(
        responses.filter((response) => response.status === 202),
      ).toHaveLength(10);
      expect(
        responses.filter((response) => response.status === 429),
      ).toHaveLength(1);
      expect(repeated.status).toBe(202);
      expect(stored.count).toBe(10);
    } finally {
      close();
    }
  });
});
