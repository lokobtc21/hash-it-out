import { Hono } from "hono";
import { Env, newId, first, all } from "../lib/db";
import { debit, awardFirstTimeAction, InsufficientBalanceError } from "../lib/ledger";
import { CONFIG } from "../lib/config";
import { requireUserId } from "../lib/auth-helper";

export const groups = new Hono<{ Bindings: Env }>();

groups.get("/", async (c) => {
  const rows = await all(c.env.DB, `SELECT * FROM groups ORDER BY created_at DESC LIMIT 100`);
  return c.json({ groups: rows });
});

groups.get("/mine", async (c) => {
  const userId = await requireUserId(c);
  if (!userId) return c.json({ error: "unauthorized" }, 401);
  const rows = await all(
    c.env.DB,
    `SELECT g.* FROM groups g
     JOIN group_memberships m ON m.group_id = g.id
     WHERE m.user_id = ?`,
    userId
  );
  return c.json({ groups: rows });
});

// POST /groups — Body: { name, visibility }. Reuses the poll-creation fee
// as its spam-prevention cost, per planning notes.
groups.post("/", async (c) => {
  const userId = await requireUserId(c);
  if (!userId) return c.json({ error: "unauthorized" }, 401);

  const { name, visibility } = await c.req.json<{ name: string; visibility: "open" | "invite" }>();
  if (!name?.trim()) return c.json({ error: "name required" }, 400);

  const db = c.env.DB;
  try {
    await debit(db, userId, CONFIG.POLL_CREATION_FEE, "group_creation_fee");
  } catch (e) {
    if (e instanceof InsufficientBalanceError) {
      return c.json({ error: "not enough credits to create a group" }, 402);
    }
    throw e;
  }

  const id = newId();
  await db
    .prepare(`INSERT INTO groups (id, name, visibility, creator_id) VALUES (?, ?, ?, ?)`)
    .bind(id, name.trim(), visibility ?? "open", userId)
    .run();
  await db
    .prepare(`INSERT INTO group_memberships (user_id, group_id) VALUES (?, ?)`)
    .bind(userId, id)
    .run();

  return c.json({ id }, 201);
});

// GET /groups/:id — detail: group info, member count, and (if logged in)
// whether the current user is already a member
groups.get("/:id", async (c) => {
  const groupId = c.req.param("id");
  const db = c.env.DB;

  const group = await first(db, `SELECT * FROM groups WHERE id = ?`, groupId);
  if (!group) return c.json({ error: "not found" }, 404);

  const memberCount = await first<{ count: number }>(
    db,
    `SELECT COUNT(*) as count FROM group_memberships WHERE group_id = ?`,
    groupId
  );

  const userId = await requireUserId(c);
  const isMember = userId
    ? !!(await first(
        db,
        `SELECT 1 FROM group_memberships WHERE group_id = ? AND user_id = ?`,
        groupId,
        userId
      ))
    : false;

  return c.json({ group, memberCount: memberCount?.count ?? 0, isMember });
});

groups.post("/:id/join", async (c) => {
  const userId = await requireUserId(c);
  if (!userId) return c.json({ error: "unauthorized" }, 401);
  const groupId = c.req.param("id");

  const db = c.env.DB;
  const group = await first<{ visibility: string }>(
    db,
    `SELECT visibility FROM groups WHERE id = ?`,
    groupId
  );
  if (!group) return c.json({ error: "not found" }, 404);
  if (group.visibility !== "open") {
    return c.json({ error: "this group is invite-only" }, 403);
  }

  await db
    .prepare(`INSERT OR IGNORE INTO group_memberships (user_id, group_id) VALUES (?, ?)`)
    .bind(userId, groupId)
    .run();

  await awardFirstTimeAction(
    db,
    userId,
    "first_group_join",
    CONFIG.FIRST_TIME_ACTION_REWARDS.first_group_join
  );

  return c.json({ ok: true });
});

// GET /groups/:id/leaderboard?season_id=... — omit season_id for all-time
groups.get("/:id/leaderboard", async (c) => {
  const groupId = c.req.param("id");
  const seasonId = c.req.query("season_id");

  if (seasonId) {
    const season = await first<{ starts_at: string; ends_at: string }>(
      c.env.DB,
      `SELECT starts_at, ends_at FROM seasons WHERE id = ?`,
      seasonId
    );
    if (!season) return c.json({ error: "season not found" }, 404);

    const rows = await all(
      c.env.DB,
      `SELECT u.id, u.handle, u.avatar_url, SUM(l.amount) as season_net
       FROM ledger_entries l
       JOIN users u ON u.id = l.user_id
       JOIN group_memberships m ON m.user_id = u.id
       WHERE m.group_id = ? AND l.unit_type = 'credits' AND l.created_at BETWEEN ? AND ?
       GROUP BY u.id
       ORDER BY season_net DESC LIMIT 100`,
      groupId,
      season.starts_at,
      season.ends_at
    );
    return c.json({ leaderboard: rows });
  }

  const rows = await all(
    c.env.DB,
    `SELECT u.id, u.handle, u.avatar_url, u.credit_balance
     FROM users u
     JOIN group_memberships m ON m.user_id = u.id
     WHERE m.group_id = ?
     ORDER BY u.credit_balance DESC LIMIT 100`,
    groupId
  );
  return c.json({ leaderboard: rows });
});
