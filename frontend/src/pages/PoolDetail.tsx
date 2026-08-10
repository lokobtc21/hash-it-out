import { apiFetch } from "../lib/api";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";

type Option = { id: string; label: string; current_pool_total: number; is_winning_option: number | null };
type Comment = { id: string; body: string; handle: string; voted_option_id: string | null };

export function PoolDetail() {
  const { id } = useParams();
  const [pool, setPool] = useState<any>(null);
  const [options, setOptions] = useState<Option[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [amount, setAmount] = useState(10);

  async function load() {
    const res = await apiFetch(`/pools/${id}`);
    const data = await res.json();
    setPool(data.pool);
    setOptions(data.options ?? []);
    setComments(data.comments ?? []);
  }

  useEffect(() => {
    load();
  }, [id]);

  async function placeBet() {
    if (!selected) return;
    await apiFetch(`/pools/${id}/wagers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ option_id: selected, amount }),
    });
    load();
  }

  if (!pool) return <div className="p-4 text-ink-secondary">Loading…</div>;

  const total = options.reduce((s, o) => s + o.current_pool_total, 0) || 1;

  return (
    <div className="px-4 py-4 space-y-6">
      <h1 className="font-display text-xl">{pool.title}</h1>

      <div className="space-y-2">
        {options.map((o) => {
          const pct = Math.round((o.current_pool_total / total) * 100);
          return (
            <button
              key={o.id}
              onClick={() => setSelected(o.id)}
              disabled={pool.status !== "open"}
              className={`w-full text-left rounded-xl border p-3 transition-colors ${
                selected === o.id ? "border-accent bg-accent/10" : "border-border bg-bg-surface"
              }`}
            >
              <div className="flex justify-between items-center mb-1">
                <span>{o.label}</span>
                <span className="font-data tabular text-ink-secondary">{pct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-bg-raised overflow-hidden">
                <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
              </div>
              {o.is_winning_option === 1 && <span className="text-win text-xs">Winner</span>}
            </button>
          );
        })}
      </div>

      {pool.status === "open" && (
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            value={amount}
            onChange={(e) => setAmount(parseInt(e.target.value) || 0)}
            className="w-24 bg-bg-surface border border-border rounded-lg px-3 py-2 font-data tabular"
          />
          <button
            onClick={placeBet}
            disabled={!selected}
            className="flex-1 bg-accent text-bg-base font-medium rounded-lg py-2 disabled:opacity-40"
          >
            Place bet
          </button>
        </div>
      )}

      <section className="space-y-3">
        <h2 className="font-display text-sm text-ink-secondary uppercase tracking-wide">Discussion</h2>
        {comments.map((c) => {
          const votedOption = options.find((o) => o.id === c.voted_option_id);
          return (
            <div key={c.id} className="text-sm">
              <span className="font-medium">{c.handle}</span>
              {votedOption && (
                <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-bg-raised text-accent font-data">
                  {votedOption.label}
                </span>
              )}
              <p className="text-ink-secondary">{c.body}</p>
            </div>
          );
        })}
      </section>
    </div>
  );
}
