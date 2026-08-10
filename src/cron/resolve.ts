import { Env, newId, all, first } from "../lib/db";
import { credit } from "../lib/ledger";
import { getCurrentBlockHeight, getBlockMiningPool, getPoolHitRates } from "../lib/mempool";
import { getCurrentBtcPriceUsd } from "../lib/price";
import { CONFIG } from "../lib/config";

/**
 * Entry point, called on a Cloudflare Workers cron trigger (e.g. every
 * minute — see wrangler.toml). Every step below is written to be safe
 * if this fires more than once for the same block/pool: resolution
 * claims a pool by flipping its status with a conditional UPDATE
 * (status='open' -> 'resolved' only if it's still 'open'), so a
 * double-fire can't double-pay.
 */
export async function runResolutionCycle(env: Env): Promise<void> {
  const currentHeight = await getCurrentBlockHeight();

  await resolveBlockHeightPools(env, currentHeight);
  await resolveDatePools(env);
  await resolvePricePools(env, currentHeight);
  await advanceMiningMarket(env, currentHeight);
}

async function claimPoolForResolution(env: Env, poolId: string): Promise<boolean> {
  const result = await env.DB.prepare(
    `UPDATE pools SET status = 'resolving' WHERE id = ? AND status IN ('open','locked')`
  )
    .bind(poolId)
    .run();
  return !!result.meta && result.meta.changes > 0;
}

async function resolveBlockHeightPools(env: Env, currentHeight: number) {
  const due = await all<{ id: string; resolution_target: string }>(
    env.DB,
    `SELECT id, resolution_target FROM pools
     WHERE resolution_source = 'block_height' AND status IN ('open','locked')
       AND CAST(resolution_target AS INTEGER) <= ?`,
    currentHeight
  );
  for (const pool of due) {
    // Reached-block-height pools need represents_true set on one option,
    // same convention as price-threshold pools — "block height X was
    // reached" is itself the event, so whichever option marks that
    // outcome wins. A pool without represents_true set has no automated
    // way to know which option is correct, so it's left for manual
    // review rather than guessing (this previously defaulted to the
    // first option, which was silently wrong for any non-trivial bet —
    // fixed here).
    const trueOption = await first<{ id: string }>(
      env.DB,
      `SELECT id FROM pool_options WHERE pool_id = ? AND represents_true = 1`,
      pool.id
    );
    if (!trueOption) {
      console.error(`Block-height pool ${pool.id} reached its target but has no represents_true option — left unresolved`);
      continue;
    }
    await settlePoolByBlockHash(env, pool.id, "mempool.space", { currentHeight }, trueOption.id);
  }
}

/**
 * Date-triggered pools. resolution_target is an ISO date/time; what
 * happens once it arrives depends on resolution_metric:
 *   'price_bucket' -> find whichever option's [range_min, range_max)
 *                      contains the current price (e.g. "BTC price on
 *                      8/11/2028", bucketed by the creator)
 *   anything else  -> not yet automatable; logged and left open rather
 *                      than guessing a winner
 */
async function resolveDatePools(env: Env) {
  const due = await all<{ id: string; resolution_target: string; resolution_metric: string | null }>(
    env.DB,
    `SELECT id, resolution_target, resolution_metric FROM pools
     WHERE resolution_source = 'date' AND status IN ('open','locked')
       AND resolution_target <= datetime('now')`
  );
  if (due.length === 0) return;

  const priceNeeded = due.some((p) => p.resolution_metric === "price_bucket");
  const price = priceNeeded ? await getCurrentBtcPriceUsd() : null;

  for (const pool of due) {
    if (pool.resolution_metric === "price_bucket" && price !== null) {
      const winner = await findPriceBucketOption(env, pool.id, price);
      if (!winner) {
        console.error(`Date pool ${pool.id}: no bucket option covers price ${price} — leaving unresolved for manual review`);
        continue;
      }
      await settlePoolGeneric(env, pool.id, "price_api", { price, resolved_at_date: pool.resolution_target }, winner);
    } else {
      console.warn(`Date pool ${pool.id} reached its date but has no automatable resolution_metric — left open`);
    }
  }
}

async function findPriceBucketOption(env: Env, poolId: string, price: number): Promise<string | null> {
  const options = await all<{ id: string; range_min: number | null; range_max: number | null }>(
    env.DB,
    `SELECT id, range_min, range_max FROM pool_options WHERE pool_id = ?`,
    poolId
  );
  const match = options.find(
    (o) => (o.range_min === null || price >= o.range_min) && (o.range_max === null || price < o.range_max)
  );
  return match?.id ?? null;
}

/**
 * Price-threshold pools ("will BTC hit $150k") — resolve as soon as the
 * comparison first becomes true, at any point while open (not tied to a
 * fixed date). Expects exactly 2 options; represents_true marks which one
 * is the "yes" outcome. Options never resolve to the false side while
 * open — they simply keep running until the threshold hits or the pool
 * is otherwise closed out.
 */
async function resolvePricePools(env: Env, _currentHeight: number) {
  const due = await all<{ id: string; resolution_target: string }>(
    env.DB,
    `SELECT id, resolution_target FROM pools
     WHERE resolution_source = 'price' AND status IN ('open','locked')`
  );
  if (due.length === 0) return;

  const price = await getCurrentBtcPriceUsd();

  for (const pool of due) {
    let target: { comparator: "above" | "below"; value: number };
    try {
      target = JSON.parse(pool.resolution_target);
    } catch {
      console.error(`Price pool ${pool.id} has an unparseable resolution_target — skipping`);
      continue;
    }

    const conditionTrue =
      target.comparator === "above" ? price >= target.value : price <= target.value;
    if (!conditionTrue) continue; // keep running, check again next cycle

    const trueOption = await first<{ id: string }>(
      env.DB,
      `SELECT id FROM pool_options WHERE pool_id = ? AND represents_true = 1`,
      pool.id
    );
    if (!trueOption) {
      console.error(`Price pool ${pool.id}: threshold met but no option has represents_true set — leaving unresolved`);
      continue;
    }

    await settlePoolGeneric(env, pool.id, "price_api", { price, threshold: target }, trueOption.id);
  }
}

/** Generic pari-mutuel settlement once a winning option is known. */
async function settlePoolGeneric(
  env: Env,
  poolId: string,
  dataSource: string,
  rawValue: Record<string, unknown>,
  winningOptionId: string
) {
  const claimed = await claimPoolForResolution(env, poolId);
  if (!claimed) return; // already being/been resolved by another run

  const db = env.DB;
  const options = await all<{ id: string; current_pool_total: number }>(
    db,
    `SELECT id, current_pool_total FROM pool_options WHERE pool_id = ?`,
    poolId
  );

  const winner = winningOptionId;
  const totalPool = options.reduce((sum, o) => sum + o.current_pool_total, 0);
  const winningTotal = options.find((o) => o.id === winner)?.current_pool_total ?? 0;

  const wagers = await all<{ id: string; user_id: string; option_id: string; amount: number }>(
    db,
    `SELECT id, user_id, option_id, amount FROM wagers WHERE pool_id = ?`,
    poolId
  );

  for (const w of wagers) {
    if (w.option_id !== winner) continue;
    // pari-mutuel: winner's share of the total pool, proportional to their stake
    const payout = winningTotal > 0 ? Math.floor((w.amount / winningTotal) * totalPool) : w.amount;
    await credit(db, w.user_id, payout, "bet_won", poolId);
    await db.prepare(`UPDATE wagers SET payout_amount = ? WHERE id = ?`).bind(payout, w.id).run();
  }

  await db
    .prepare(`UPDATE pool_options SET is_winning_option = (id = ?) WHERE pool_id = ?`)
    .bind(winner, poolId)
    .run();
  await db
    .prepare(`UPDATE pools SET status = 'resolved', resolved_at = datetime('now') WHERE id = ?`)
    .bind(poolId)
    .run();

  // Creation-fee refund, scaled by engagement (distinct bettors), per plan.
  const distinctBettors = new Set(wagers.map((w) => w.user_id)).size;
  const pool = await first<{ creator_id: string; creation_fee_paid: number }>(
    db,
    `SELECT creator_id, creation_fee_paid FROM pools WHERE id = ?`,
    poolId
  );
  if (pool && pool.creation_fee_paid > 0) {
    const engagementRatio = Math.min(distinctBettors / 10, 1); // 10+ distinct bettors = full refund; tune as needed
    const refund = Math.floor(pool.creation_fee_paid * engagementRatio);
    if (refund > 0) {
      await credit(db, pool.creator_id, refund, "poll_creation_refund", poolId);
      await db
        .prepare(`UPDATE pools SET creation_fee_refunded = ? WHERE id = ?`)
        .bind(refund, poolId)
        .run();
    }
  }

  await db
    .prepare(
      `INSERT INTO resolution_events (id, pool_id, data_source, raw_value_returned)
       VALUES (?, ?, ?, ?)`
    )
    .bind(newId(), poolId, dataSource, JSON.stringify(rawValue))
    .run();
}

async function settlePoolByBlockHash(
  env: Env,
  poolId: string,
  dataSource: string,
  rawValue: Record<string, unknown>,
  winningOptionId: string
) {
  await settlePoolGeneric(env, poolId, dataSource, rawValue, winningOptionId);
}

/**
 * Advances the continuous mining-pool market: resolves the round for
 * the latest confirmed block, pays out at each bettor's locked
 * multiplier, recalculates hit-rate odds over the rolling window, and
 * opens the next round.
 */
async function advanceMiningMarket(env: Env, currentHeight: number) {
  const db = env.DB;
  const market = await first<{ id: string; window_blocks: number }>(
    db,
    `SELECT id, window_blocks FROM mining_markets LIMIT 1`
  );
  if (!market) return; // market not yet seeded — see README setup steps

  const round = await first<{ id: string; target_block_height: number }>(
    db,
    `SELECT id, target_block_height FROM mining_market_rounds WHERE market_id = ? AND status = 'open'`,
    market.id
  );
  if (!round || round.target_block_height > currentHeight) return; // nothing to resolve yet

  const claimed = await db
    .prepare(`UPDATE mining_market_rounds SET status = 'resolving' WHERE id = ? AND status = 'open'`)
    .bind(round.id)
    .run();
  if (!claimed.meta || claimed.meta.changes === 0) return; // already claimed by another run

  const winningPool = await getBlockMiningPool(round.target_block_height);

  const wagers = await all<{
    id: string;
    user_id: string;
    pool_name: string;
    amount: number;
    locked_multiplier: number;
  }>(db, `SELECT * FROM mining_market_wagers WHERE round_id = ?`, round.id);

  for (const w of wagers) {
    if (w.pool_name !== winningPool) continue;
    const payout = Math.floor(w.amount * w.locked_multiplier);
    await credit(db, w.user_id, payout, "mining_market_payout", undefined);
    await db
      .prepare(`UPDATE mining_market_wagers SET payout_amount = ? WHERE id = ?`)
      .bind(payout, w.id)
      .run();
  }

  await db
    .prepare(
      `UPDATE mining_market_rounds SET status = 'resolved', winning_pool_name = ?, resolved_at = datetime('now') WHERE id = ?`
    )
    .bind(winningPool, round.id)
    .run();

  await db
    .prepare(
      `INSERT INTO resolution_events (id, mining_market_round_id, data_source, raw_value_returned)
       VALUES (?, ?, 'mempool.space', ?)`
    )
    .bind(newId(), round.id, JSON.stringify({ height: round.target_block_height, winningPool }))
    .run();

  // Open the next round with freshly recalculated odds.
  const hitRates = await getPoolHitRates(market.window_blocks);
  const nextRoundId = newId();
  await db
    .prepare(
      `INSERT INTO mining_market_rounds (id, market_id, target_block_height) VALUES (?, ?, ?)`
    )
    .bind(nextRoundId, market.id, currentHeight + 1)
    .run();

  for (const [poolName, hitRate] of Object.entries(hitRates)) {
    const multiplier = hitRate > 0 ? 1 / hitRate : 0;
    await db
      .prepare(
        `INSERT INTO mining_market_odds (round_id, pool_name, recent_hit_rate, payout_multiplier)
         VALUES (?, ?, ?, ?)`
      )
      .bind(nextRoundId, poolName, hitRate, multiplier)
      .run();
  }
}
