import { apiFetch } from "../lib/api";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { PoolCard, Pool } from "../components/PoolCard";

type GroupInfo = { group: { id: string; name: string; visibility: string }; memberCount: number; isMember: boolean };
type LeaderEntry = { id: string; handle: string; credit_balance: number };

export function GroupDetail() {
  const { id } = useParams();
  const [info, setInfo] = useState<GroupInfo | null>(null);
  const [pools, setPools] = useState<Pool[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderEntry[]>([]);
  const [tab, setTab] = useState<"pools" | "leaderboard">("pools");

  async function load() {
    const [infoRes, poolsRes, lbRes] = await Promise.all([
      apiFetch(`/groups/${id}`).then((r) => r.json()),
      apiFetch(`/pools?scope=group&group_id=${id}`).then((r) => r.json()),
      apiFetch(`/groups/${id}/leaderboard`).then((r) => r.json()),
    ]);
    setInfo(infoRes);
    setPools(poolsRes.pools ?? []);
    setLeaderboard(lbRes.leaderboard ?? []);
  }

  useEffect(() => {
    load();
  }, [id]);

  async function join() {
    await apiFetch(`/groups/${id}/join`, { method: "POST" });
    load();
  }

  if (!info?.group) return <div className="p-4 text-ink-secondary">Loading…</div>;

  return (
    <div className="px-4 py-4 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-xl">{info.group.name}</h1>
          <p className="text-ink-secondary text-sm">
            {info.memberCount} member{info.memberCount === 1 ? "" : "s"} · {info.group.visibility}
          </p>
        </div>
        {!info.isMember && info.group.visibility === "open" && (
          <button onClick={join} className="bg-accent text-bg-base text-sm font-medium rounded-lg px-4 py-2">
            Join
          </button>
        )}
      </div>

      <div className="flex gap-2">
        {(["pools", "leaderboard"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-3 py-1.5 rounded-full text-sm capitalize ${
              tab === t ? "bg-accent text-bg-base" : "bg-bg-surface border border-border text-ink-secondary"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "pools" ? (
        pools.length === 0 ? (
          <p className="text-ink-secondary text-sm py-8 text-center">No group pools yet.</p>
        ) : (
          <div className="space-y-3">
            {pools.map((p) => (
              <PoolCard key={p.id} pool={p} />
            ))}
          </div>
        )
      ) : (
        <div className="space-y-1">
          {leaderboard.map((e, i) => (
            <div
              key={e.id}
              className="flex items-center gap-3 bg-bg-surface border border-border rounded-xl px-3 py-2"
            >
              <span className="font-data tabular text-ink-secondary w-6">{i + 1}</span>
              <span className="flex-1">{e.handle}</span>
              <span className="font-data tabular text-accent">{e.credit_balance.toLocaleString()}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
