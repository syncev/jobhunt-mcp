/** Static bearer token (claude.ai custom connector, "API key" sign-in method). */
export async function isAuthorized(request: Request, token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const m = /^Bearer ([^\s]+)$/.exec(request.headers.get("Authorization") ?? "");
  if (!m || !m[1]) return false;
  // Compare fixed-length digests so the time taken does not depend on the token.
  const [a, b] = await Promise.all([sha256(m[1]), sha256(token)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}
