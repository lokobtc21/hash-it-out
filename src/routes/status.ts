import { Hono } from "hono";
import { Env, all } from "../lib/db";
import { getCurrentBlockHeight } from "../lib/mempool";
import { getCurrentBtcPriceUsd } from "../lib/price";

export const status = new Hono<{ Bindings: Env }>();

// GET /status — powers the persistent top bar: price, block height, and
// a per-source health check for the green/red status light.
status.get("/", async (c) => {
  const sources: Record<string, { ok: boolean; value?: unknown; error?: string }> = {};

  try {
    sources.mempool = { ok: true, value: await getCurrentBlockHeight() };
  } catch (e) {
    sources.mempool = { ok: false, error: String(e) };
  }

  try {
    sources.price = { ok: true, value: await getCurrentBtcPriceUsd() };
  } catch (e) {
    sources.price = { ok: false, error: String(e) };
  }

  const allOk = Object.values(sources).every((s) => s.ok);
  return c.json({ healthy: allOk, sources });
});

// GET /audit-log — public, paginated feed of every resolution event.
// This is the "don't trust, verify" page — deliberately simple.
status.get("/audit-log", async (c) => {
  const rows = await all(
    c.env.DB,
    `SELECT * FROM resolution_events ORDER BY resolved_at DESC LIMIT 100`
  );
  return c.json({ events: rows });
});
