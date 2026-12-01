import {
  authenticateCloudflareAccess,
  type AccessVerificationOptions,
  type CloudflareAccessEnv,
} from "./cloudflare-access.js";
import type { AdminAuth, HeaderSource } from "./identity.js";

/** Everything the admin surface needs to identify a caller. */
export interface AdminAuthEnv extends CloudflareAccessEnv {
  /**
   * Shared secret accepted as `Authorization: Bearer <token>`. The fallback for
   * a deployment without Access, and for local development.
   */
  ADMIN_TOKEN?: string;
}

/**
 * Identifies the caller for the admin surface.
 *
 * Fails closed: with neither Access nor a token configured, every admin request
 * is refused. An admin API that is reachable because nobody finished setting up
 * authentication is the worst possible default, and this is the one place where
 * a missing environment variable would silently remove every protection on
 * approve, hide and delete.
 *
 * Any Access configuration selects that provider exclusively: an incomplete
 * setup or rejected assertion must never fall back to a leftover shared token.
 */
export async function authenticateAdmin(
  request: HeaderSource,
  env: AdminAuthEnv,
  options: AccessVerificationOptions = {},
): Promise<AdminAuth> {
  if (env.ACCESS_TEAM_DOMAIN || env.ACCESS_AUD) {
    return authenticateCloudflareAccess(request, env, options);
  }

  if (env.ADMIN_TOKEN) {
    const header = request.header("authorization") ?? "";
    const presented = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!presented) {
      return { ok: false, status: 401, reason: "No bearer token" };
    }
    // Length-independent comparison: `===` on strings returns early and leaks
    // how much of the token was right to anyone who can time the response.
    if (!constantTimeEquals(presented, env.ADMIN_TOKEN)) {
      return { ok: false, status: 401, reason: "Bearer token does not match" };
    }
    return { ok: true, actor: "token" };
  }

  return {
    ok: false,
    status: 500,
    reason:
      "Admin API is not configured. Set ACCESS_TEAM_DOMAIN and ACCESS_AUD, or ADMIN_TOKEN.",
  };
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) {
    difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return difference === 0;
}

/**
 * Rejects a mutation that a browser says came from another site.
 *
 * This matters specifically because Access authenticates with a **cookie**, and
 * a cookie is attached to a request the browser makes on another site's behalf.
 * A bearer token is not, so the check is redundant on the token path — but it
 * costs nothing and covers the configuration that will actually be deployed.
 *
 * Absent headers are allowed through: a non-browser client (curl, a test) has
 * no origin to declare, and the auth check already ran. Present headers must
 * agree with the complete origin (scheme, host and port).
 */
export function isSameOrigin(
  request: HeaderSource,
  requestUrl: string,
): { ok: true } | { ok: false; reason: string } {
  const origin = request.header("origin");
  if (origin) {
    try {
      if (new URL(origin).origin !== new URL(requestUrl).origin) {
        return { ok: false, reason: `Origin ${origin} is not this origin` };
      }
    } catch {
      return { ok: false, reason: `Unparseable Origin header` };
    }
  }

  const site = request.header("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return { ok: false, reason: `Sec-Fetch-Site: ${site}` };
  }

  return { ok: true };
}
