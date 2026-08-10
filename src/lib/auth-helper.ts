import { getCookie } from "hono/cookie";
import { Env } from "./db";
import { verifySessionToken } from "./session";

/** Returns the authenticated user's id, or null if the session cookie is missing/invalid/expired. */
export async function requireUserId(c: { req: any; env: Env }): Promise<string | null> {
  const token = getCookie(c as any, "session");
  if (!token) return null;
  return verifySessionToken(token, c.env.SESSION_SECRET);
}
