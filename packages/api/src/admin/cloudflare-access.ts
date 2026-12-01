import {
  createRemoteJWKSet,
  customFetch,
  jwtVerify,
  type RemoteJWKSet,
} from "jose";
import type { AdminAuth, HeaderSource } from "./identity.js";

export interface CloudflareAccessEnv {
  /** Team domain without a scheme or path, e.g. yourteam.cloudflareaccess.com. */
  ACCESS_TEAM_DOMAIN?: string;
  /** Audience of the Access application whose policy admits administrators. */
  ACCESS_AUD?: string;
}

export interface AccessVerificationOptions {
  fetchImpl?: typeof fetch;
  now?: () => number;
}

// Reuse the resolver so jose can cache keys and coalesce concurrent fetches.
// Its cooldown also prevents an unknown kid from causing a fetch per request.
const keySets = new Map<string, RemoteJWKSet>();

/**
 * Access's allow policy is the admin allowlist. A valid token for some other
 * application must not grant access, even if the same team signed it.
 */
export async function authenticateCloudflareAccess(
  request: HeaderSource,
  env: CloudflareAccessEnv,
  options: AccessVerificationOptions = {},
): Promise<AdminAuth> {
  const teamDomain = env.ACCESS_TEAM_DOMAIN;
  const audience = env.ACCESS_AUD;
  if (!teamDomain || !audience) {
    return {
      ok: false,
      status: 500,
      reason:
        "Access configuration requires both ACCESS_TEAM_DOMAIN and ACCESS_AUD.",
    };
  }

  const assertion = request.header("cf-access-jwt-assertion");
  if (!assertion) {
    return {
      ok: false,
      status: 401,
      reason:
        "No Access assertion. Cover /api/admin/* in the Access application, not only /admin.",
    };
  }

  try {
    let keys = keySets.get(teamDomain);
    if (!keys) {
      keys = createRemoteJWKSet(
        new URL(`https://${teamDomain}/cdn-cgi/access/certs`),
        {
          cacheMaxAge: 5 * 60_000,
          [customFetch]: options.fetchImpl ?? fetch,
        },
      );
      keySets.set(teamDomain, keys);
    }

    const { payload } = await jwtVerify(assertion, keys, {
      algorithms: ["RS256"],
      issuer: `https://${teamDomain}`,
      audience,
      requiredClaims: ["exp"],
      currentDate: new Date((options.now ?? Date.now)()),
    });

    // Audit entries need a usable identity, not an arbitrary custom JWT claim.
    const actor = payload.email ?? payload.sub;
    if (typeof actor !== "string" || !actor.trim()) {
      return {
        ok: false,
        status: 401,
        reason: "Token carries no valid identity",
      };
    }
    return { ok: true, actor };
  } catch (error) {
    return {
      ok: false,
      status: 401,
      reason: `Access token verification failed: ${String(error)}`,
    };
  }
}
