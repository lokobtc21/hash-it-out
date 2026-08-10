import { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { Env, newId, first } from "../lib/db";
import { credit, awardFirstTimeAction } from "../lib/ledger";
import { createSessionToken } from "../lib/session";
import { CONFIG } from "../lib/config";

export const auth = new Hono<{ Bindings: Env }>();

const X_AUTHORIZE_URL = "https://twitter.com/i/oauth2/authorize";
const X_TOKEN_URL = "https://api.twitter.com/2/oauth2/token";
const X_ME_URL = "https://api.twitter.com/2/users/me?user.fields=profile_image_url";

// Step 1: redirect the user to X to authorize.
async function sha256Base64Url(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  let binary = "";
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

auth.get("/login", async (c) => {
  const state = crypto.randomUUID();
  const codeVerifier = crypto.randomUUID() + crypto.randomUUID();
  const codeChallenge = await sha256Base64Url(codeVerifier);

  setCookie(c, "oauth_state", state, { httpOnly: true, secure: true, maxAge: 600 });
  setCookie(c, "oauth_verifier", codeVerifier, { httpOnly: true, secure: true, maxAge: 600 });

  const params = new URLSearchParams({
    response_type: "code",
    client_id: c.env.X_CLIENT_ID,
    redirect_uri: `${new URL(c.req.url).origin}/auth/callback`,
    scope: "users.read tweet.read",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });

  return c.redirect(`${X_AUTHORIZE_URL}?${params.toString()}`);
});

// Step 2: X redirects back here with a code.
auth.get("/callback", async (c) => {
  const url = new URL(c.req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const savedState = getCookie(c, "oauth_state");
  const verifier = getCookie(c, "oauth_verifier");

  if (!code || !state || state !== savedState || !verifier) {
    return c.json({ error: "invalid oauth state" }, 400);
  }

  // Exchange code for token. X's API is metered per-request as of Feb
  // 2026 (see planning notes) — this is the one call that happens on
  // every login, so it's the one to watch cost on as usage grows.
  const tokenRes = await fetch(X_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: `${url.origin}/auth/callback`,
      code_verifier: verifier,
      client_id: c.env.X_CLIENT_ID,
    }),
  });
  if (!tokenRes.ok) return c.json({ error: "token exchange failed" }, 502);
  const { access_token } = await tokenRes.json<{ access_token: string }>();

  const meRes = await fetch(X_ME_URL, {
    headers: { Authorization: `Bearer ${access_token}` },
  });
  if (!meRes.ok) return c.json({ error: "failed to fetch X profile" }, 502);
  const me = await meRes.json<{
    data: { id: string; username: string; profile_image_url?: string };
  }>();

  const db = c.env.DB;
  let user = await first<{ id: string }>(
    db,
    `SELECT id FROM users WHERE x_id = ?`,
    me.data.id
  );

  let isNewUser = false;
  if (!user) {
    isNewUser = true;
    const id = newId();
    await db
      .prepare(
        `INSERT INTO users (id, x_id, handle, avatar_url) VALUES (?, ?, ?, ?)`
      )
      .bind(id, me.data.id, me.data.username, me.data.profile_image_url ?? null)
      .run();
    user = { id };
    await credit(db, id, CONFIG.SIGNUP_GRANT, "signup_grant");
  }

  await applyDailyLoginBonus(db, user.id);

  const token = await createSessionToken(user.id, c.env.SESSION_SECRET);
  setCookie(c, "session", token, {
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    maxAge: 60 * 60 * 24 * 30,
  });

  return c.redirect(isNewUser ? "/onboarding" : "/");
});

async function applyDailyLoginBonus(db: D1Database, userId: string) {
  const user = await first<{ last_login_at: string | null; login_streak_days: number }>(
    db,
    `SELECT last_login_at, login_streak_days FROM users WHERE id = ?`,
    userId
  );
  if (!user) return;

  const today = new Date().toISOString().slice(0, 10);
  const lastLoginDay = user.last_login_at?.slice(0, 10);
  if (lastLoginDay === today) return; // already claimed today

  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const newStreak = lastLoginDay === yesterday ? user.login_streak_days + 1 : 1;

  await db
    .prepare(
      `UPDATE users SET last_login_at = datetime('now'), login_streak_days = ? WHERE id = ?`
    )
    .bind(newStreak, userId)
    .run();

  await credit(db, userId, CONFIG.DAILY_LOGIN_BONUS, "daily_bonus");

  const streakBonus = CONFIG.LOGIN_STREAK_BONUSES[newStreak];
  if (streakBonus) {
    await credit(db, userId, streakBonus, `login_streak_${newStreak}`);
  }
}
