import { Hono } from "hono";
import { Env, newId, first, all } from "../lib/db";
import { credit, debit, awardFirstTimeAction, InsufficientBalanceError } from "../lib/ledger";
import { CONFIG } from "../lib/config";
import { requireUserId } from "../lib/auth-helper";

export const pools = new Hono<{ Bindings: Env }>();

// GET /pools?scope=global|group|private&group_id=... — feed
pools.get("/", async (c) => {
  const scope = c.req.query("scope") ?? "global";
  const groupId = c.req.query("group_id");

  const rows = groupId
    ? await all(
        c.env.DB,
        `SELECT p.*, 
           (SELECT json_group_array(json_object('id', o.id, 'label', o.label, 'total', o.current_pool_total))
            FROM pool_options o WHERE o.pool_id = p.id) as options
         FROM pools p WHERE p.scope = 'group' AND p.group_id = ? AND p.status IN ('open','locked') ORDER BY p.created_at DESC LIMIT 50`,
        groupId
      )
    : await all(
        c.env.DB,
        `SELECT p.*, 
           (SELECT json_group_array(json_object('id', o.id, 'label', o.label, 'total', o.current_pool_total))
            FROM pool_options o WHERE o.pool_id = p.id) as options
         FROM pools p WHERE p.scope = ? AND p.status IN ('open','locked') ORDER BY p.created_at DESC LIMIT 50`,
        scope
      );
  return c.json({ pools: rows });
});

// GET /pools/:id — detail, with options, comments, and (if resolved) the resolution proof
pools.get("/:id", async (c) => {
  const id = c.req.param("id");
  const db = c.env.DB;

  const pool = await first(db, `SELECT * FROM pools WHERE id = ?`, id);
  if (!pool) return c.json({ error: "not found" }, 404);

  const options = await all(db, `SELECT * FROM pool_options WHERE pool_id = ?`, id);
  const comments = await all(
    db,
    `SELECT c.*, u.handle, u.avatar_url
     FROM comments c JOIN users u ON u.id = c.user_id
     WHERE c.pool_id = ? ORDER BY c.created_at ASC`,
    id
  );
  const resolution = await first(
    db,
    `SELECT * FROM resolution_events WHERE pool_id = ? ORDER BY resolved_at DESC LIMIT 1`,
    id
  );

  return c.json({ pool, options, comments, resolution });
});

// POST /pools — create a pool. Body: { type, scope, group_id?, title,
// resolution_source, resolution_target, options: string[], locks_at? }
pools.post("/", async (c) => {
  const userId = await requireUserId(c);
  if (!userId) return c.json({ error: "unauthorized" }, 401);

  const body = await c.req.json<{
    type: "binary" | "multi" | "numeric_range";
    scope: "global" | "group" | "private";
    group_id?: string;
    title: string;
    resolution_source: "block_height" | "date" | "price";
    resolution_target: string;
    resolution_metric?: "price_bucket"; // required for date+numeric_range pools
    options: { label: string; range_min?: number; range_max?: number; represents_true?: boolean }[];
    locks_at?: string;
  }>();

  if (!body.title || !body.options || body.options.length < 2) {
    return c.json({ error: "title and at least 2 options are required" }, 400);
  }
  if (body.resolution_source === "price" && body.options.length !== 2) {
    return c.json({ error: "price-threshold pools must have exactly 2 options" }, 400);
  }
  if (body.resolution_source === "price" && !body.options.some((o) => o.represents_true)) {
    return c.json({ error: "one option must be marked represents_true for price-threshold pools" }, 400);
  }
  if (body.type === "numeric_range" && !body.options.every((o) => o.range_min != null || o.range_max != null)) {
    return c.json({ error: "numeric_range options need range_min and/or range_max" }, 400);
  }

  const db = c.env.DB;

  try {
    await debit(db, userId, CONFIG.POLL_CREATION_FEE, "poll_creation_fee");
  } catch (e) {
    if (e instanceof InsufficientBalanceError) {
      return c.json({ error: "not enough credits to create a poll" }, 402);
    }
    throw e;
  }

  const poolId = newId();
  await db
    .prepare(
      `INSERT INTO pools (id, type, scope, group_id, creator_id, title, resolution_source,
         resolution_target, resolution_metric, locks_at, creation_fee_paid)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      poolId,
      body.type,
      body.scope,
      body.group_id ?? null,
      userId,
      body.title,
      body.resolution_source,
      body.resolution_target,
      body.resolution_metric ?? null,
      body.locks_at ?? null,
      CONFIG.POLL_CREATION_FEE
    )
    .run();

  for (const opt of body.options) {
    await db
      .prepare(
        `INSERT INTO pool_options (id, pool_id, label, range_min, range_max, represents_true)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(
        newId(),
        poolId,
        opt.label,
        opt.range_min ?? null,
        opt.range_max ?? null,
        opt.represents_true ? 1 : null
      )
      .run();
  }

  await awardFirstTimeAction(db, userId, "first_poll", CONFIG.FIRST_TIME_ACTION_REWARDS.first_poll);

  return c.json({ id: poolId }, 201);
});

// POST /pools/:id/wagers — place a bet. Body: { option_id, amount }
pools.post("/:id/wagers", async (c) => {
  const userId = await requireUserId(c);
  if (!userId) return c.json({ error: "unauthorized" }, 401);

  const poolId = c.req.param("id");
  const { option_id, amount } = await c.req.json<{ option_id: string; amount: number }>();

  if (!Number.isInteger(amount) || amount <= 0) {
    return c.json({ error: "amount must be a positive integer" }, 400);
  }
  if (amount > CONFIG.BET_CAP_DEFAULT) {
    return c.json({ error: `bet exceeds the ${CONFIG.BET_CAP_DEFAULT} credit cap` }, 400);
  }

  const db = c.env.DB;
  const pool = await first<{ status: string }>(db, `SELECT status FROM pools WHERE id = ?`, poolId);
  if (!pool) return c.json({ error: "pool not found" }, 404);
  if (pool.status !== "open") return c.json({ error: "pool is not open for wagers" }, 409);

  try {
    await debit(db, userId, amount, "bet_placed", poolId);
  } catch (e) {
    if (e instanceof InsufficientBalanceError) {
      return c.json({ error: "insufficient balance" }, 402);
    }
    throw e;
  }

  const wagerId = newId();
  await db
    .prepare(
      `INSERT INTO wagers (id, user_id, pool_id, option_id, amount) VALUES (?, ?, ?, ?, ?)`
    )
    .bind(wagerId, userId, poolId, option_id, amount)
    .run();

  await db
    .prepare(`UPDATE pool_options SET current_pool_total = current_pool_total + ? WHERE id = ?`)
    .bind(amount, option_id)
    .run();

  await awardFirstTimeAction(db, userId, "first_bet", CONFIG.FIRST_TIME_ACTION_REWARDS.first_bet);

  return c.json({ id: wagerId }, 201);
});

// POST /pools/:id/comments — Body: { body, voted_option_id? }
pools.post("/:id/comments", async (c) => {
  const userId = await requireUserId(c);
  if (!userId) return c.json({ error: "unauthorized" }, 401);

  const poolId = c.req.param("id");
  const { body: text, voted_option_id } = await c.req.json<{
    body: string;
    voted_option_id?: string;
  }>();
  if (!text?.trim()) return c.json({ error: "comment body required" }, 400);

  const db = c.env.DB;
  const commentId = newId();
  await db
    .prepare(
      `INSERT INTO comments (id, user_id, pool_id, body, voted_option_id) VALUES (?, ?, ?, ?, ?)`
    )
    .bind(commentId, userId, poolId, text.trim(), voted_option_id ?? null)
    .run();

  return c.json({ id: commentId }, 201);
});
