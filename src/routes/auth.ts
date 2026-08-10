import { Hono } from "hono";
import { setCookie } from "hono/cookie";
import { Env, newId, first } from "../lib/db";
import { credit } from "../lib/ledger";
import { createSessionToken } from "../lib/session";
import { verifyNostrEvent, NostrEvent } from "../lib/nostr";
import { CONFIG } from "../lib/config";

export const auth = new Hono<{ Bindings: Env }>();

const CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const NOSTR_AUTH_KIND = 27235; // NIP-98 HTTP Auth

// Step 1: client asks for a one-time nonce to sign.
auth.post("/nostr/challenge", async (c) => {
  const id = newId();
  await c.env.DB.prepare(`INSERT INTO auth_challenges (id) VALUES (?)`).bind(id).run();
  return c.json({ challenge: id });
});

// Step 2: client posts back a Nostr event (kind 27235) signed by their
// extension, containing our challenge in a "challenge" tag. We verify the
// signature, confirm the nonce is real/unused/fresh, then log them in.
auth.post("/nostr/verify", async (c) => {
  const event = await c.req.json<NostrEvent>();
  const db = c.env.DB;

  if (event.kind !== NOSTR_AUTH_KIND) {
    return c.json({ error: "unexpected event kind" }, 400);
  }

  // created_at must be recent — limits how long a captured signed event
  // could ever be replayed, even before we check the nonce below.
  const ageSeconds = Math.abs(Date.now() / 1000 - event.created_at);
  if (ageSeconds > 300) {
    return c.json({ error: "event timestamp too old or in the future" }, 400);
  }

  const challengeTag = event.tags.find((t) => t[0] === "challenge")?.[1];
  if (!challengeTag) return c.json({ error: "missing challenge tag" }, 400);

  const challenge = await first<{ id: string; created_at: string; used: number }>(
    db,
    `SELECT id, created_at, used FROM auth_challenges WHERE id = ?`,
    challengeTag
  );
  if (!challenge || challenge.used) {
    return c.json({ error: "invalid or already-used challenge" }, 400);
  }
  const issuedAt = new Date(challenge.created_at + "Z").getTime();
  if (Date.now() - issuedAt > CHALLENGE_TTL_MS) {
    return c.json({ error: "challenge expired — try again" }, 400);
  }

  const valid = await verifyNostrEvent(event);
  if (!valid) return c.json({ error: "invalid signature" }, 401);

  // Consume the nonce immediately so this exact signed event can never be
  // replayed, even if someone captured it in transit.
  await db.prepare(`UPDATE auth_challenges SET used = 1 WHERE id = ?`).bind(challengeTag).run();

  const pubkey = event.pubkey.toLowerCase();
  let user = await first<{ id: string; handle: string }>(
    db,
    `SELECT id, handle FROM users WHERE nostr_pubkey = ?`,
    pubkey
  );

  let isNewUser = false;
  if (!user) {
    isNewUser = true;
    const id = newId();
    const defaultHandle = `user_${pubkey.slice(0, 8)}`; // placeholder until they set a real one
    await db
      .prepare(`INSERT INTO users (id, nostr_pubkey, handle) VALUES (?, ?, ?)`)
      .bind(id, pubkey, defaultHandle)
      .run();
    user = { id, handle: defaultHandle };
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

  return c.json({ ok: true, isNewUser, handle: user.handle });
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
