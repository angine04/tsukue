/** Only the request headers are needed at the authentication boundary. */
export interface HeaderSource {
  header(name: string): string | undefined;
}

/** Business handlers consume an authorised actor, never a provider's token. */
export type AdminAuth =
  | { ok: true; actor: string }
  | { ok: false; status: 401 | 500; reason: string };
