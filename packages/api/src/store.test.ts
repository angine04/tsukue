import { describe, expect, it } from "vitest";
import type { D1Database } from "./env.js";
import { resolveReplyParent } from "./store.js";

function commentDb(rows: Record<string, unknown>) {
  return {
    prepare() {
      return {
        bind(id: string) {
          return {
            async first<T>() {
              return (rows[id] ?? null) as T | null;
            },
          };
        },
      };
    },
  } as unknown as D1Database;
}

const parentRow = {
  id: "parent-en",
  slug: "on-slowness",
  lang: "en",
  parent_id: null,
  status: "approved",
};

describe("resolveReplyParent", () => {
  it("rejects a parent for the same slug in another language", async () => {
    const db = commentDb({ "parent-en": parentRow });

    await expect(
      resolveReplyParent(db, {
        parentId: "parent-en",
        slug: "on-slowness",
        lang: "fr",
      }),
    ).resolves.toBeNull();
  });

  it("treats omitted language as the stored null language", async () => {
    const db = commentDb({
      "parent-null": { ...parentRow, id: "parent-null", lang: null },
    });

    await expect(
      resolveReplyParent(db, {
        parentId: "parent-null",
        slug: "on-slowness",
      }),
    ).resolves.toBe("parent-null");
  });

  it("flattens only when both child and thread root match post and language", async () => {
    const db = commentDb({
      "child-en": {
        ...parentRow,
        id: "child-en",
        parent_id: "root-en",
      },
      "root-en": parentRow,
    });

    await expect(
      resolveReplyParent(db, {
        parentId: "child-en",
        slug: "on-slowness",
        lang: "en",
      }),
    ).resolves.toBe("parent-en");
  });

  it("rejects a child whose root has a different language", async () => {
    const db = commentDb({
      "child-en": {
        ...parentRow,
        id: "child-en",
        parent_id: "root-fr",
      },
      "root-fr": { ...parentRow, id: "root-fr", lang: "fr" },
    });

    await expect(
      resolveReplyParent(db, {
        parentId: "child-en",
        slug: "on-slowness",
        lang: "en",
      }),
    ).resolves.toBeNull();
  });
});
