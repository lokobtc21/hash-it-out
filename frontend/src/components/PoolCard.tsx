import { Link } from "react-router-dom";

type Option = { id: string; label: string; total: number };
export type Pool = {
  id: string;
  title: string;
  status: string;
  resolution_source: string;
  options: Option[] | string; // API returns json_group_array as a string; parse before use
};

export function PoolCard({ pool }: { pool: Pool }) {
  const options: Option[] = typeof pool.options === "string" ? JSON.parse(pool.options) : pool.options;
  const total = options.reduce((sum, o) => sum + o.total, 0) || 1;

  return (
    <Link
      to={`/pools/${pool.id}`}
      className="block bg-bg-surface border border-border rounded-2xl p-4 hover:border-accent/50 transition-colors"
    >
      <div className="flex items-start justify-between gap-2 mb-3">
        <h3 className="font-display font-medium text-ink-primary leading-snug">{pool.title}</h3>
        <span className="shrink-0 text-xs font-data text-ink-secondary uppercase tracking-wide">
          {pool.resolution_source.replace("_", " ")}
        </span>
      </div>

      {/* Live split bar */}
      <div className="h-2 rounded-full overflow-hidden flex bg-bg-raised mb-2">
        {options.map((o, i) => (
          <div
            key={o.id}
            className={i === 0 ? "bg-accent" : "bg-ink-secondary"}
            style={{ width: `${(o.total / total) * 100}%` }}
          />
        ))}
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {options.map((o) => (
          <span key={o.id} className="font-data tabular text-ink-secondary">
            {o.label} <span className="text-ink-primary">{Math.round((o.total / total) * 100)}%</span>
          </span>
        ))}
      </div>
    </Link>
  );
}
