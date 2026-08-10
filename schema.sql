-- Consensus — D1 (SQLite) schema
-- v1 scope: credits only. unit_type columns are included now so real-sats
-- support later is a config change, not a schema rewrite.

CREATE TABLE users (
  id TEXT PRIMARY KEY,               -- internal uuid
  nostr_pubkey TEXT UNIQUE NOT NULL, -- hex-encoded Nostr public key, this is the identity
  handle TEXT NOT NULL,              -- user-chosen display name, set on first login
  avatar_url TEXT,
  credit_balance INTEGER NOT NULL DEFAULT 0,
  reputation_score INTEGER NOT NULL DEFAULT 0,
  theme_preference TEXT NOT NULL DEFAULT 'dark', -- 'dark' | 'light'
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT,
  login_streak_days INTEGER NOT NULL DEFAULT 0
);

-- Short-lived, single-use nonces for the Nostr login handshake. A row is
-- created when a client asks to log in, and consumed (used=1) the moment
-- it's redeemed — prevents a signed login event ever being replayed.
CREATE TABLE auth_challenges (
  id TEXT PRIMARY KEY,               -- the nonce itself
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  used INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'open', -- 'open' | 'invite'
  creator_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE group_memberships (
  user_id TEXT NOT NULL REFERENCES users(id),
  group_id TEXT NOT NULL REFERENCES groups(id),
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, group_id)
);

-- pools: covers global polls, group polls, H2H/private pools, and
-- one-off block/date/price-based bets. Continuous markets (mining pool
-- race) use mining_markets/mining_market_rounds instead — see below.
CREATE TABLE pools (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,                -- 'binary' | 'multi' | 'numeric_range'
  scope TEXT NOT NULL,               -- 'global' | 'group' | 'private'
  group_id TEXT REFERENCES groups(id),
  creator_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  resolution_source TEXT NOT NULL,   -- 'block_height' | 'date' | 'price'
  resolution_target TEXT NOT NULL,   -- meaning depends on source+metric, see resolution_metric below
  -- for 'date' pools: what gets checked when the date arrives.
  --   'price_bucket' -> compare price against each option's range_min/range_max
  --   NULL           -> no built-in metric; needs custom per-pool resolution logic
  -- for 'price' pools: resolution_target is JSON {"comparator":"above"|"below","value":N};
  --   resolves as soon as the comparison first becomes true. Options should be exactly
  --   2 rows, with pool_options.represents_true marking which one is the "true" outcome.
  resolution_metric TEXT,
  status TEXT NOT NULL DEFAULT 'open', -- 'open' | 'locked' | 'resolving' | 'resolved' | 'cancelled'
  creation_fee_paid INTEGER NOT NULL DEFAULT 0,
  creation_fee_refunded INTEGER NOT NULL DEFAULT 0,
  opens_at TEXT NOT NULL DEFAULT (datetime('now')),
  locks_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT
);

CREATE TABLE pool_options (
  id TEXT PRIMARY KEY,
  pool_id TEXT NOT NULL REFERENCES pools(id),
  label TEXT NOT NULL,
  current_pool_total INTEGER NOT NULL DEFAULT 0, -- sum of wagers on this option
  is_winning_option INTEGER,             -- NULL until resolved, then 0/1
  -- numeric_range / price_bucket pools only: creator-defined bucket bounds.
  -- range_max NULL means "and above" (open-ended top bucket); range_min
  -- NULL means "and below" (open-ended bottom bucket).
  range_min REAL,
  range_max REAL,
  -- 'price' threshold pools only: which of the two options represents the
  -- condition being true (0/1). NULL for all other pool types.
  represents_true INTEGER
);

CREATE TABLE wagers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  pool_id TEXT NOT NULL REFERENCES pools(id),
  option_id TEXT NOT NULL REFERENCES pool_options(id),
  amount INTEGER NOT NULL,
  payout_amount INTEGER,             -- set on resolution; NULL until then
  placed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Single source of truth for every balance change. Powers both the
-- payout math and the public audit log.
CREATE TABLE ledger_entries (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL,           -- positive = credit, negative = debit
  unit_type TEXT NOT NULL DEFAULT 'credits', -- 'credits' | 'sats' (future)
  reason TEXT NOT NULL,              -- 'signup_grant' | 'daily_bonus' | 'bet_placed' |
                                      -- 'bet_won' | 'poll_creation_fee' | 'poll_creation_refund' |
                                      -- 'mining_market_payout'
  related_pool_id TEXT REFERENCES pools(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Every automated resolution, win or lose — feeds the public audit log.
CREATE TABLE resolution_events (
  id TEXT PRIMARY KEY,
  pool_id TEXT REFERENCES pools(id),
  mining_market_round_id TEXT,       -- set instead of pool_id for mining-market rounds
  data_source TEXT NOT NULL,         -- 'mempool.space' | 'price_api'
  raw_value_returned TEXT NOT NULL,  -- JSON blob of what the API actually returned
  resolved_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  pool_id TEXT NOT NULL REFERENCES pools(id),
  body TEXT NOT NULL,
  voted_option_id TEXT REFERENCES pool_options(id), -- denormalized at post time
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE invites (
  id TEXT PRIMARY KEY,
  pool_id TEXT NOT NULL REFERENCES pools(id),
  invited_pubkey TEXT NOT NULL,      -- Nostr pubkey of the invitee; resolves to a user
                                      -- once/if that pubkey logs in and creates an account
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'accepted' | 'declined'
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- One-time achievement-style rewards (first bet, first poll, etc).
-- Farm-resistant by construction: each row can only exist once per user.
CREATE TABLE first_time_actions (
  user_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL,              -- 'first_bet' | 'first_poll' | 'first_group_join' | 'first_win'
  achieved_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, action)
);

-- The continuous "which mining pool hits the next block" market.
-- One persistent market row + one round row per block resolved.
CREATE TABLE mining_markets (
  id TEXT PRIMARY KEY,
  window_blocks INTEGER NOT NULL DEFAULT 1000, -- rolling window size
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE mining_market_rounds (
  id TEXT PRIMARY KEY,
  market_id TEXT NOT NULL REFERENCES mining_markets(id),
  target_block_height INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', -- 'open' | 'resolved'
  winning_pool_name TEXT,
  opened_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT
);

-- odds snapshot per known mining pool, recalculated as blocks land
CREATE TABLE mining_market_odds (
  round_id TEXT NOT NULL REFERENCES mining_market_rounds(id),
  pool_name TEXT NOT NULL,
  recent_hit_rate REAL NOT NULL,     -- e.g. 0.20 for 20%
  payout_multiplier REAL NOT NULL,   -- ~= 1 / recent_hit_rate
  PRIMARY KEY (round_id, pool_name)
);

CREATE TABLE mining_market_wagers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  round_id TEXT NOT NULL REFERENCES mining_market_rounds(id),
  pool_name TEXT NOT NULL,
  amount INTEGER NOT NULL,
  locked_multiplier REAL NOT NULL,   -- multiplier at time of bet, honored even if odds shift before resolution
  payout_amount INTEGER,
  placed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE seasons (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,             -- e.g. "Season 1: to the next halving"
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL
);

CREATE INDEX idx_wagers_pool ON wagers(pool_id);
CREATE INDEX idx_wagers_user ON wagers(user_id);
CREATE INDEX idx_ledger_user ON ledger_entries(user_id);
CREATE INDEX idx_ledger_created ON ledger_entries(created_at);
CREATE INDEX idx_pools_status ON pools(status);
CREATE INDEX idx_comments_pool ON comments(pool_id);
