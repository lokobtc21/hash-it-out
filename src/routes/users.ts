import { Hono } from "hono";
import { Env, all, first } from "../lib/db";
import { requireUserId } from "../lib/auth-helper";

export const users = new Hono<{ Bindings: Env }>();

users.get("/me", async (c) => {
  const userId = await requireUserId(c);
  if (!userId) return c.json({ error: "unauthorized" }, 401);

  const db = c.env.DB;
  const user = await first(
    db,
    `SELECT id, handle, avatar_url, credit_balance, reputation_score, login_streak_days
     FROM users WHERE id = ?`,
    userId
  );
  if (!user) return c.json({ error: "not found" }, 404);

  const activeBets = await all(
    db,
    `SELECT w.id, w.amount, w.placed_at, p.id as pool_id, p.title, o.label as option_label
     FROM wagers w
     JOIN pools p ON p.id = w.pool_id
     JOIN pool_options o ON o.id = w.option_id
     WHERE w.user_id = ? AND p.status IN ('open','locked')
     ORDER BY w.placed_at DESC LIMIT 50`,
    userId
  );

  const history = await all(
    db,
    `SELECT w.id, w.amount, w.payout_amount, w.placed_at, p.title, o.label as option_label
     FROM wagers w
     JOIN pools p ON p.id = w.pool_id
     JOIN pool_options o ON o.id = w.option_id
     WHERE w.user_id = ? AND p.status = 'resolved'
     ORDER BY w.placed_at DESC LIMIT 50`,
    userId
  );

  const wins = history.filter((h: any) => (h.payout_amount ?? 0) > 0).length;
  const winRate = history.length > 0 ? wins / history.length : null;

  return c.json({ user, activeBets, history, winRate });
});
