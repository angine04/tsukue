import { describe, expect, it } from "vitest";
import { optOutToken, readOptOutToken } from "./tokens.js";

const KEY = btoa(
  String.fromCharCode(...Array.from({ length: 32 }, (_, index) => index + 1)),
);
const OTHER_KEY = btoa(
  String.fromCharCode(...Array.from({ length: 32 }, (_, index) => 200 - index)),
);

const thread = {
  emailHash: "abc123",
  scope: "thread" as const,
  threadId: "comment-1",
};

const everything = {
  emailHash: "abc123",
  scope: "all" as const,
  threadId: "",
};

describe("optOutToken", () => {
  it("round-trips a thread opt-out", async () => {
    const token = await optOutToken(thread, KEY);
    expect(await readOptOutToken(token, KEY)).toEqual(thread);
  });

  it("round-trips a blanket opt-out", async () => {
    const token = await optOutToken(everything, KEY);
    expect(await readOptOutToken(token, KEY)).toEqual(everything);
  });

  it("keeps an email hash out of the token", async () => {
    const token = await optOutToken(
      { emailHash: "deadbeef", scope: "all", threadId: "" },
      KEY,
    );
    expect(token).not.toContain("@");
  });

  it("refuses a token signed under a different encryption key", async () => {
    const token = await optOutToken(thread, OTHER_KEY);
    expect(await readOptOutToken(token, KEY)).toBeNull();
  });

  it("refuses a token whose payload was edited", async () => {
    const token = await optOutToken(thread, KEY);
    const [, signature] = token.split(".");

    // The same signature over a different address: exactly what somebody would
    // try in order to unsubscribe a reader who is not them.
    const forgedPayload = btoa("someone-else|thread|comment-1")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

    expect(
      await readOptOutToken(`${forgedPayload}.${signature}`, KEY),
    ).toBeNull();
  });

  it("refuses anything that is not one of our tokens", async () => {
    for (const bad of ["", ".", "nonsense", "a.b.c", "..", "onlyonepart"]) {
      expect(await readOptOutToken(bad, KEY), bad).toBeNull();
    }
  });

  it("refuses a thread token that names no thread", async () => {
    // Signed honestly, but a `thread` scope with an empty id would look like the
    // blanket row's shape once it reached the query, so it must not survive.
    const token = await optOutToken(
      { emailHash: "abc123", scope: "thread", threadId: "" },
      KEY,
    );
    expect(await readOptOutToken(token, KEY)).toBeNull();
  });

  it("refuses a scope that is not one of the two", async () => {
    const token = await optOutToken(
      { emailHash: "abc123", scope: "all", threadId: "" },
      KEY,
    );
    const [, signature] = token.split(".");
    const forged = btoa("abc123|everything|")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    expect(await readOptOutToken(`${forged}.${signature}`, KEY)).toBeNull();
  });
});
