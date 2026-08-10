import { useState } from "react";
import { useStatus } from "../hooks/useStatus";
import { BitcoinMark } from "./BitcoinMark";

export function TopBar() {
  const status = useStatus();
  const [expanded, setExpanded] = useState(false);

  const price = status?.sources.price?.value;
  const height = status?.sources.mempool?.value;
  const healthy = status?.healthy ?? null; // null = still loading

  return (
    <div className="sticky top-0 z-20 bg-bg-surface/95 backdrop-blur border-b border-border">
      <div className="flex items-center gap-4 px-4 py-2 text-sm font-data tabular">
        <BitcoinMark className="w-5 h-5" />

        <span className="text-ink-secondary">
          BTC{" "}
          <span className="text-ink-primary">
            {price ? `$${price.toLocaleString()}` : "—"}
          </span>
        </span>

        <span className="text-ink-secondary">
          Block <span className="text-ink-primary">{height ?? "—"}</span>
        </span>

        <button
          onClick={() => setExpanded((e) => !e)}
          className="ml-auto flex items-center gap-1.5"
          aria-label="API status"
        >
          <span
            className={`inline-block w-2 h-2 rounded-full ${
              healthy === null ? "bg-ink-secondary" : healthy ? "bg-win" : "bg-loss"
            }`}
          />
        </button>
      </div>

      {expanded && status && (
        <div className="px-4 pb-2 text-xs font-data text-ink-secondary space-y-0.5">
          {Object.entries(status.sources).map(([name, s]) => (
            <div key={name} className="flex justify-between">
              <span>{name}</span>
              <span className={s.ok ? "text-win" : "text-loss"}>{s.ok ? "OK" : "down"}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
