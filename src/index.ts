import { Hono } from "hono";
import { cors } from "hono/cors";
import { Env } from "./lib/db";
import { auth } from "./routes/auth";
import { users } from "./routes/users";
import { pools } from "./routes/pools";
import { groups } from "./routes/groups";
import { leaderboard } from "./routes/leaderboard";
import { miningMarket } from "./routes/mining-market";
import { status } from "./routes/status";
import { runResolutionCycle } from "./cron/resolve";

const app = new Hono<{ Bindings: Env }>();

app.use("*", cors()); // tighten to your actual frontend origin before shipping

app.route("/auth", auth);
app.route("/users", users);
app.route("/pools", pools);
app.route("/groups", groups);
app.route("/leaderboard", leaderboard);
app.route("/mining-market", miningMarket);
app.route("/status", status);

export default {
  fetch: app.fetch,

  // Runs on the cron schedule set in wrangler.toml — this is the
  // automated resolution engine. Cloudflare guarantees at-least-once
  // execution, which is exactly why every write in resolve.ts is built
  // to be safe under a duplicate run.
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runResolutionCycle(env));
  },
};
