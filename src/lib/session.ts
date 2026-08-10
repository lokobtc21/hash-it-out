// Signed session tokens. Payload is `${userId}.${expiresAtMs}`, signed
// with HMAC-SHA256 over a server-only secret so a client can't forge or
// alter it. Deliberately dependency-free (uses Web Crypto, available in
// Workers) rather than pulling in a JWT library for something this small.

async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  let binary = "";
  for (const byte of new Uint8Array(sig)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days, matches the old cookie maxAge

export async function createSessionToken(userId: string, secret: string): Promise<string> {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload = `${userId}.${expiresAt}`;
  const sig = await hmac(secret, payload);
  return `${payload}.${sig}`;
}

/** Returns the userId if the token is validly signed and not expired, else null. */
export async function verifySessionToken(token: string, secret: string): Promise<string | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userId, expiresAtStr, sig] = parts;

  const expectedSig = await hmac(secret, `${userId}.${expiresAtStr}`);
  if (sig !== expectedSig) return null; // tampered or forged

  const expiresAt = parseInt(expiresAtStr, 10);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return null; // expired

  return userId;
}
