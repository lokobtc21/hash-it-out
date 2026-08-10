import { Hono } from "hono";
import { Env, all, first } from "../lib/db";

export const leaderboard = new Hono<{ Bindings: Env }>();

// GET /leaderboard/seasons — list of seasons, for the frontend toggle
leaderboard.get("/seasons", async (c) => {
  const rows = await all(c.env.DB, `SELECT * FROM seasons ORDER BY starts_at DESC`);
  return c.json({ seasons: rows });
});

// GET /leaderboard — all-time global leaderboard, by current balance
leaderboard.get("/", async (c) => {
  const seasonId = c.req.query("season_id");

  if (seasonId) {
    const rows = await seasonLeaderboard(c.env, seasonId);
    if (rows === null) return c.json({ error: "season not found" }, 404);
    return c.json({ leaderboard: rows });
  }

  const rows = await all(
    c.env.DB,
    `SELECT id, handle, avatar_url, credit_balance, reputation_score
     FROM users ORDER BY credit_balance DESC LIMIT 100`
  );
  return c.json({ leaderboard: rows });
});

/**
 * Season leaderboards rank by net credits earned *during the season*
 * (summed straight from the ledger), not absolute balance — balance
 * carries over between seasons, so ranking by it would let an early
 * leader coast on an old lead forever. This gives every season a clean
 * slate, matching the "halving-aligned seasons" decision from planning.
 */
async function seasonLeaderboard(env: Env, seasonId: string) {
  const season = await first<{ starts_at: string; ends_at: string }>(
    env.DB,
    `SELECT starts_at, ends_at FROM seasons WHERE id = ?`,
    seasonId
  );
  if (!season) return null;

  return all(
    env.DB,
    `SELECT u.id, u.handle, u.avatar_url, SUM(l.amount) as season_net
     FROM ledger_entries l
     JOIN users u ON u.id = l.user_id
     WHERE l.unit_type = 'credits' AND l.created_at BETWEEN ? AND ?
     GROUP BY u.id
     ORDER BY season_net DESC
     LIMIT 100`,
    season.starts_at,
    season.ends_at
  );
}
