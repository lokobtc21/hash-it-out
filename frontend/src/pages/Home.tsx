import { apiFetch } from "../lib/api";
import { useEffect, useState } from "react";
import { PoolCard, Pool } from "../components/PoolCard";

const FILTERS = ["Trending", "Ending Soon", "New"] as const;

export function Home() {
  const [pools, setPools] = useState<Pool[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("Trending");

  useEffect(() => {
    apiFetch("/pools?scope=global")
      .then((r) => r.json())
      .then((d) => setPools(d.pools ?? []));
  }, []);

  return (
    <div className="px-4 py-4 space-y-4">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-full text-sm whitespace-nowrap ${
              filter === f
                ? "bg-accent text-bg-base font-medium"
                : "bg-bg-surface text-ink-secondary border border-border"
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {pools.length === 0 ? (
        <p className="text-ink-secondary text-sm py-12 text-center">
          No pools yet — be the first to create one.
        </p>
      ) : (
        <div className="space-y-3">
          {pools.map((p) => (
            <PoolCard key={p.id} pool={p} />
          ))}
        </div>
      )}
    </div>
  );
}
