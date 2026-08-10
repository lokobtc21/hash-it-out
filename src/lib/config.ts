// Credit-economy constants. These were left as "open items" in planning —
// values below are reasonable starting defaults, change freely.
export const CONFIG = {
  SIGNUP_GRANT: 500,              // one-time credits on account creation
  DAILY_LOGIN_BONUS: 25,          // credits per day, claimed once/day
  BET_CAP_DEFAULT: 100,           // max credits on a single wager (polls/H2H)
  BET_CAP_MINING_MARKET: 25,      // lower cap — this market recurs every ~10 min
  POLL_CREATION_FEE: 50,          // cost to create a poll
  POLL_CREATION_MIN_REFUND_PCT: 0, // refund floor for a poll with zero engagement
  POLL_CREATION_MAX_REFUND_PCT: 1, // refund ceiling for a highly-engaged poll
  MINING_MARKET_WINDOW_BLOCKS: 1000, // ~1 week, rolling odds recalculation window
  FIRST_TIME_ACTION_REWARDS: {
    first_bet: 50,
    first_poll: 50,
    first_group_join: 50,
    first_win: 100,
  } as Record<string, number>,
  LOGIN_STREAK_BONUSES: {
    3: 50,
    7: 150,
    14: 300,
  } as Record<number, number>,
} as const;
