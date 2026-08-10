import { apiFetch } from "../lib/api";
import { useEffect, useState } from "react";

type Entry = {
  id: string;
  handle: string;
  credit_balance?: number;
  season_net?: number;
};
type Season = { id: string; name: string; starts_at: string; ends_at: string };

export function Leaderboard() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [seasonId, setSeasonId] = useState<string | null>(null); // null = all-time

  useEffect(() => {
    apiFetch("/leaderboard/seasons")
      .then((r) => r.json())
      .then((d) => setSeasons(d.seasons ?? []));
  }, []);

  useEffect(() => {
    const url = seasonId ? `/leaderboard?season_id=${seasonId}` : "/leaderboard";
    apiFetch(url)
      .then((r) => r.json())
      .then((d) => setEntries(d.leaderboard ?? []));
  }, [seasonId]);

  return (
    <div className="px-4 py-4">
      <h1 className="font-display text-xl mb-3">Leaderboard</h1>

      <div className="flex gap-2 overflow-x-auto pb-3">
        <button
          onClick={() => setSeasonId(null)}
          className={`px-3 py-1.5 rounded-full text-sm whitespace-nowrap ${
            seasonId === null ? "bg-accent text-bg-base" : "bg-bg-surface border border-border text-ink-secondary"
          }`}
        >
          All-time
        </button>
        {seasons.map((s) => (
          <button
            key={s.id}
            onClick={() => setSeasonId(s.id)}
            className={`px-3 py-1.5 rounded-full text-sm whitespace-nowrap ${
              seasonId === s.id ? "bg-accent text-bg-base" : "bg-bg-surface border border-border text-ink-secondary"
            }`}
          >
            {s.name}
          </button>
        ))}
      </div>

      <div className="space-y-1">
        {entries.map((e, i) => {
          const value = seasonId ? e.season_net ?? 0 : e.credit_balance ?? 0;
          return (
            <div
              key={e.id}
              className="flex items-center gap-3 bg-bg-surface border border-border rounded-xl px-3 py-2"
            >
              <span className="font-data tabular text-ink-secondary w-6">{i + 1}</span>
              <span className="flex-1">{e.handle}</span>
              <span className="font-data tabular text-accent">
                {value >= 0 ? "+" : ""}
                {value.toLocaleString()}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
