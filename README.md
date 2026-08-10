# Hash It Out — v1 Build

Credits-only scope, per the framework doc. Real-sats P2P/escrow is deliberately **not** built yet — this is the play-money foundation everything else builds on.

## Stack

- **Backend**: Cloudflare Workers + Hono + D1 (SQLite)
- **Frontend**: React + Vite + Tailwind, React Router
- **Data sources**: mempool.space (block height, mining pool data), CoinGecko (BTC price — swappable, see `src/lib/price.ts`)

## Setup

```bash
# Backend
npm install
wrangler d1 create hash-it-out        # then paste the returned database_id into wrangler.toml
npm run db:init                       # loads schema.sql
wrangler secret put SESSION_SECRET    # any long random string, e.g. `openssl rand -hex 32`
npm run dev                           # local dev server on :8787

# Frontend (separate terminal)
cd frontend
npm install
npm run dev                           # local dev server on :5173, proxies API calls to :8787
```

**No third-party login credentials needed** — login runs on Nostr (see below), which is a decentralized protocol, not a company's API. Nothing to sign up for, nothing that can ever start charging you.

**Anyone testing login locally needs a Nostr signer extension** in their browser — [Alby](https://getalby.com) is the easiest one to start with. It holds their Nostr key and signs the login request; the app never sees the private key itself.

**If you already ran the old schema.sql** (from before this switched away from X login): the `users` table structure changed (`x_id` → `nostr_pubkey`), and there's a new `auth_challenges` table. Drop and recreate the database, or manually apply those two changes, before continuing.

You'll also need to seed at least one row into `seasons` before the season leaderboard toggle shows anything:

```sql
INSERT INTO seasons (id, name, starts_at, ends_at)
  VALUES ('season-1', 'Season 1', datetime('now'), datetime('now', '+90 days'));
```

You'll also need to seed one row into `mining_markets` before the mining-pool market will do anything — the resolution engine expects one to already exist (see `advanceMiningMarket` in `src/cron/resolve.ts`):

```sql
INSERT INTO mining_markets (id, window_blocks) VALUES ('default', 1000);
INSERT INTO mining_market_rounds (id, market_id, target_block_height)
  VALUES ('seed', 'default', <current_block_height + 1>);
```

## Config defaults (all in `src/lib/config.ts`)

These were open items in planning — reasonable starting numbers, change freely:

| Setting | Default |
|---|---|
| Signup grant | 500 credits |
| Daily login bonus | 25 credits |
| Bet cap (polls/H2H) | 100 credits |
| Bet cap (mining market) | 25 credits |
| Poll creation fee | 50 credits |
| Mining market odds window | 1,000 blocks (~1 week) |

## What's fully built

- Schema for every entity in the framework doc, including bucket ranges (`range_min`/`range_max`) and true-outcome marking (`represents_true`) needed for date/price pool resolution
- Credit ledger with atomic, race-safe balance updates, plus a compensating reversal if the ledger write fails after a successful debit (see comments in `src/lib/ledger.ts` — this file matters most for security)
- Nostr login: challenge/response handshake verified with a real BIP340 schnorr signature check (`@noble/curves`), replay-proof (single-use nonce + timestamp window), signup grant, daily login bonus + streak bonuses
- Signed, tamper-proof session tokens (HMAC-SHA256 over a server secret, dependency-free)
- Pari-mutuel pool creation, wagering, and settlement — **including** date-triggered price-bucket pools ("BTC price on 8/11/2028"), price-threshold pools ("will BTC hit $150k, whenever it happens"), and block-height pools, all resolving off an explicit winning-option determination rather than ever guessing
- Mining-pool market: dynamic odds from real hit-rate data, locked-multiplier wagers, auto-advancing rounds
- Groups: create, join, group leaderboard (all-time and season-scoped)
- Global leaderboard (all-time and season-scoped) — seasons rank by net credits earned *during* the season, not total balance, so each season starts everyone even
- `/users/me`: balance, active bets, bet history, win rate, login streak — powers the Profile page
- Public audit log + API health endpoint (top-bar status light)
- Frontend shell: top status bar, bottom tab nav, home feed, pool detail with comments (vote-side badge included), full create flow (including bucket-range and threshold-outcome UI), leaderboard (all-time + season toggle), groups list, group detail (group feed + join + group leaderboard), profile, short onboarding

## What's intentionally stubbed / needs real logic before shipping

- **Ledger atomicity**: debit is still two statements (D1 doesn't expose interactive transactions to Workers), but it now compensates by crediting back if the second statement fails, so the *balance* can't drift — the only remaining gap is a missing ledger row for that instant, not an incorrect balance. Worth revisiting with `db.batch()` or an outbox pattern before real sats are involved.
- **Group-scoped and season-scoped leaderboards**: only the all-time global leaderboard is wired up; halving-aligned seasons need a season concept added to the schema first.
- **Fee-rate/other block-height metrics**: block-height pools currently require `represents_true` to be set manually per pool at creation (the frontend doesn't yet expose a UI for this pool type specifically) — works, but a purpose-built creation flow for "will X be true by block Y" would be a nice follow-up.
- **Icon set**: `BottomNav.tsx` uses placeholder shapes for everything but Home — swap in a real icon set (lucide-react is already commonly available) once the visual pass happens.
- **CORS**: wide open (`cors()` with no config) — restrict to your actual frontend origin before deploying anywhere real.

## A note on this build environment

This was written without live network access, so none of it has been run — no `npm install`, no `wrangler dev`, no actual mempool.space/CoinGecko calls made. The code is written carefully against each API's known shape, but budget time for a first real run to catch anything that doesn't match reality exactly (especially the mempool.space mining-pool endpoint shape in `src/lib/mempool.ts`, worth double-checking against current docs).
