import { Hono } from "hono";
import { Env, newId, first, all } from "../lib/db";
import { debit, awardFirstTimeAction, InsufficientBalanceError } from "../lib/ledger";
import { CONFIG } from "../lib/config";
import { requireUserId } from "../lib/auth-helper";

export const miningMarket = new Hono<{ Bindings: Env }>();

// GET /mining-market — current open round + live odds per pool
miningMarket.get("/", async (c) => {
  const db = c.env.DB;
  const round = await first<{ id: string; target_block_height: number }>(
    db,
    `SELECT id, target_block_height FROM mining_market_rounds WHERE status = 'open' ORDER BY opened_at DESC LIMIT 1`
  );
  if (!round) return c.json({ error: "market not yet seeded" }, 404);

  const odds = await all(
    db,
    `SELECT pool_name, recent_hit_rate, payout_multiplier FROM mining_market_odds WHERE round_id = ?`,
    round.id
  );
  return c.json({ round, odds, bet_cap: CONFIG.BET_CAP_MINING_MARKET });
});

// POST /mining-market/wagers — Body: { pool_name, amount }
miningMarket.post("/wagers", async (c) => {
  const userId = await requireUserId(c);
  if (!userId) return c.json({ error: "unauthorized" }, 401);

  const { pool_name, amount } = await c.req.json<{ pool_name: string; amount: number }>();
  if (!Number.isInteger(amount) || amount <= 0) {
    return c.json({ error: "amount must be a positive integer" }, 400);
  }
  if (amount > CONFIG.BET_CAP_MINING_MARKET) {
    return c.json({ error: `bet exceeds the ${CONFIG.BET_CAP_MINING_MARKET} credit cap for this market` }, 400);
  }

  const db = c.env.DB;
  const round = await first<{ id: string }>(
    db,
    `SELECT id FROM mining_market_rounds WHERE status = 'open' ORDER BY opened_at DESC LIMIT 1`
  );
  if (!round) return c.json({ error: "market not open" }, 409);

  const odds = await first<{ payout_multiplier: number }>(
    db,
    `SELECT payout_multiplier FROM mining_market_odds WHERE round_id = ? AND pool_name = ?`,
    round.id,
    pool_name
  );
  if (!odds) return c.json({ error: "unknown pool name for this round" }, 400);

  try {
    await debit(db, userId, amount, "bet_placed");
  } catch (e) {
    if (e instanceof InsufficientBalanceError) return c.json({ error: "insufficient balance" }, 402);
    throw e;
  }

  const wagerId = newId();
  await db
    .prepare(
      `INSERT INTO mining_market_wagers (id, user_id, round_id, pool_name, amount, locked_multiplier)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(wagerId, userId, round.id, pool_name, amount, odds.payout_multiplier)
    .run();

  await awardFirstTimeAction(db, userId, "first_bet", CONFIG.FIRST_TIME_ACTION_REWARDS.first_bet);

  return c.json({ id: wagerId, locked_multiplier: odds.payout_multiplier }, 201);
});
