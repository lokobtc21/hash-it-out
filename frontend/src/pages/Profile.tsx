import { apiFetch } from "../lib/api";
import { useEffect, useState } from "react";

type Bet = {
  id: string;
  amount: number;
  payout_amount?: number | null;
  title: string;
  option_label: string;
};

type Me = {
  user: { handle: string; credit_balance: number; reputation_score: number; login_streak_days: number };
  activeBets: Bet[];
  history: Bet[];
  winRate: number | null;
};

export function Profile() {
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    apiFetch("/users/me")
      .then((r) => r.json())
      .then(setMe)
      .catch(() => setMe(null));
  }, []);

  if (!me?.user) {
    return (
      <div className="px-4 py-4 text-ink-secondary text-sm">
        Log in to see your profile.
      </div>
    );
  }

  return (
    <div className="px-4 py-4 space-y-5">
      <h1 className="font-display text-xl">@{me.user.handle}</h1>

      <div className="grid grid-cols-2 gap-3">
        <div className="bg-bg-surface border border-border rounded-2xl p-4">
          <p className="text-ink-secondary text-xs uppercase tracking-wide">Balance</p>
          <p className="font-data text-2xl text-accent tabular">{me.user.credit_balance.toLocaleString()}</p>
        </div>
        <div className="bg-bg-surface border border-border rounded-2xl p-4">
          <p className="text-ink-secondary text-xs uppercase tracking-wide">Win rate</p>
          <p className="font-data text-2xl tabular">
            {me.winRate !== null ? `${Math.round(me.winRate * 100)}%` : "—"}
          </p>
        </div>
      </div>

      {me.user.login_streak_days > 1 && (
        <p className="text-sm text-ink-secondary">
          🔥 {me.user.login_streak_days} day login streak
        </p>
      )}

      <section>
        <h2 className="text-xs text-ink-secondary uppercase tracking-wide mb-2">Active bets</h2>
        {me.activeBets.length === 0 ? (
          <p className="text-sm text-ink-secondary">Nothing in play right now.</p>
        ) : (
          <div className="space-y-2">
            {me.activeBets.map((b) => (
              <div key={b.id} className="bg-bg-surface border border-border rounded-xl px-3 py-2 text-sm">
                <div className="flex justify-between">
                  <span>{b.title}</span>
                  <span className="font-data tabular text-accent">{b.amount}</span>
                </div>
                <span className="text-ink-secondary text-xs">{b.option_label}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="text-xs text-ink-secondary uppercase tracking-wide mb-2">History</h2>
        {me.history.length === 0 ? (
          <p className="text-sm text-ink-secondary">No resolved bets yet.</p>
        ) : (
          <div className="space-y-2">
            {me.history.map((b) => {
              const won = (b.payout_amount ?? 0) > 0;
              return (
                <div key={b.id} className="bg-bg-surface border border-border rounded-xl px-3 py-2 text-sm">
                  <div className="flex justify-between">
                    <span>{b.title}</span>
                    <span className={`font-data tabular ${won ? "text-win" : "text-loss"}`}>
                      {won ? `+${b.payout_amount}` : `-${b.amount}`}
                    </span>
                  </div>
                  <span className="text-ink-secondary text-xs">{b.option_label}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
