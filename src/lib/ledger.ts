import { newId } from "./db";

export class InsufficientBalanceError extends Error {
  constructor() {
    super("Insufficient credit balance");
  }
}

/**
 * Credits a user's balance and records the ledger entry.
 * Safe under concurrency: the balance update is a single atomic SQL
 * statement (never "read balance in JS, write new value back").
 */
export async function credit(
  db: D1Database,
  userId: string,
  amount: number,
  reason: string,
  relatedPoolId?: string
): Promise<void> {
  if (amount <= 0) throw new Error("credit amount must be positive");

  await db
    .prepare(`UPDATE users SET credit_balance = credit_balance + ? WHERE id = ?`)
    .bind(amount, userId)
    .run();

  await db
    .prepare(
      `INSERT INTO ledger_entries (id, user_id, amount, unit_type, reason, related_pool_id)
       VALUES (?, ?, ?, 'credits', ?, ?)`
    )
    .bind(newId(), userId, amount, reason, relatedPoolId ?? null)
    .run();
}

/**
 * Debits a user's balance. Throws InsufficientBalanceError and writes
 * NOTHING if the user doesn't have enough — the WHERE clause makes the
 * check-and-debit a single atomic statement, so two concurrent debits
 * can never both succeed and push a balance negative.
 */
export async function debit(
  db: D1Database,
  userId: string,
  amount: number,
  reason: string,
  relatedPoolId?: string
): Promise<void> {
  if (amount <= 0) throw new Error("debit amount must be positive");

  const result = await db
    .prepare(
      `UPDATE users SET credit_balance = credit_balance - ?
       WHERE id = ? AND credit_balance >= ?`
    )
    .bind(amount, userId, amount)
    .run();

  if (!result.meta || result.meta.changes === 0) {
    throw new InsufficientBalanceError();
  }

  // The debit above and this insert are two separate statements — D1
  // doesn't expose interactive transactions to Workers, so they can't be
  // made truly atomic. If the insert fails, compensate by crediting the
  // amount straight back rather than leaving the balance silently wrong.
  // This keeps the *balance* correct under a partial failure; it does
  // leave a gap in the ledger's audit trail for that instant (no
  // "attempted debit" row exists to explain the bounce). Good enough for
  // v1's credits-only scope — before real sats are involved, replace
  // this whole function with a D1 db.batch() pair once batch semantics
  // are confirmed to support the conditional check needed here, or move
  // to a queue-based/outbox pattern.
  try {
    await db
      .prepare(
        `INSERT INTO ledger_entries (id, user_id, amount, unit_type, reason, related_pool_id)
         VALUES (?, ?, ?, 'credits', ?, ?)`
      )
      .bind(newId(), userId, -amount, reason, relatedPoolId ?? null)
      .run();
  } catch (err) {
    await db
      .prepare(`UPDATE users SET credit_balance = credit_balance + ? WHERE id = ?`)
      .bind(amount, userId)
      .run();
    throw new Error(
      `Ledger write failed after debit; balance was reversed. Original error: ${err}`
    );
  }
}

/** Awards a one-time achievement credit if the user hasn't already claimed it. */
export async function awardFirstTimeAction(
  db: D1Database,
  userId: string,
  action: string,
  amount: number
): Promise<boolean> {
  const result = await db
    .prepare(
      `INSERT INTO first_time_actions (user_id, action) VALUES (?, ?)
       ON CONFLICT (user_id, action) DO NOTHING`
    )
    .bind(userId, action)
    .run();

  if (!result.meta || result.meta.changes === 0) {
    return false; // already claimed
  }

  await credit(db, userId, amount, `first_time_${action}`);
  return true;
}
