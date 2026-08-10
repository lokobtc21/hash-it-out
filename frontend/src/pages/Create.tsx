import { apiFetch } from "../lib/api";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

type OptionDraft = { label: string; range_min?: string; range_max?: string; represents_true?: boolean };

export function Create() {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [scope, setScope] = useState<"global" | "group" | "private">("global");
  const [pollType, setPollType] = useState<"binary" | "multi" | "numeric_range">("binary");
  const [resolutionSource, setResolutionSource] = useState<"block_height" | "date" | "price">(
    "block_height"
  );
  const [resolutionTarget, setResolutionTarget] = useState("");
  const [thresholdComparator, setThresholdComparator] = useState<"above" | "below">("above");
  const [thresholdValue, setThresholdValue] = useState("");
  const [options, setOptions] = useState<OptionDraft[]>([{ label: "" }, { label: "" }]);
  const [error, setError] = useState<string | null>(null);

  const isBucketPool = resolutionSource === "date" && pollType === "numeric_range";
  const isThresholdPool = resolutionSource === "price";

  function updateOption(i: number, patch: Partial<OptionDraft>) {
    const next = [...options];
    next[i] = { ...next[i], ...patch };
    setOptions(next);
  }

  async function submit() {
    setError(null);

    const target = isThresholdPool
      ? JSON.stringify({ comparator: thresholdComparator, value: parseFloat(thresholdValue) })
      : resolutionTarget;

    const payload = {
      type: pollType,
      scope,
      title,
      resolution_source: resolutionSource,
      resolution_target: target,
      resolution_metric: isBucketPool ? "price_bucket" : undefined,
      options: options
        .filter((o) => o.label)
        .map((o) => ({
          label: o.label,
          range_min: isBucketPool && o.range_min ? parseFloat(o.range_min) : undefined,
          range_max: isBucketPool && o.range_max ? parseFloat(o.range_max) : undefined,
          represents_true: isThresholdPool ? !!o.represents_true : undefined,
        })),
    };

    const res = await apiFetch("/pools", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const body = await res.json();
      setError(body.error ?? "Something went wrong");
      return;
    }
    const { id } = await res.json();
    navigate(`/pools/${id}`);
  }

  return (
    <div className="px-4 py-4 space-y-5">
      <h1 className="font-display text-xl">Create</h1>

      <div className="flex gap-2">
        {(["global", "group", "private"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setScope(s)}
            className={`px-3 py-1.5 rounded-full text-sm capitalize ${
              scope === s ? "bg-accent text-bg-base" : "bg-bg-surface border border-border text-ink-secondary"
            }`}
          >
            {s === "private" ? "H2H / Private" : s}
          </button>
        ))}
      </div>

      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="What are we predicting?"
        className="w-full bg-bg-surface border border-border rounded-lg px-3 py-2"
      />

      <div className="space-y-2">
        <label className="text-xs text-ink-secondary uppercase tracking-wide">Resolves by</label>
        <select
          value={resolutionSource}
          onChange={(e) => setResolutionSource(e.target.value as any)}
          className="w-full bg-bg-surface border border-border rounded-lg px-3 py-2"
        >
          <option value="block_height">Block height reached</option>
          <option value="date">A specific date (e.g. price on a future date)</option>
          <option value="price">Price crosses a threshold, whenever it happens</option>
        </select>

        {resolutionSource === "block_height" && (
          <input
            value={resolutionTarget}
            onChange={(e) => setResolutionTarget(e.target.value)}
            placeholder="e.g. 920000"
            className="w-full bg-bg-surface border border-border rounded-lg px-3 py-2 font-data"
          />
        )}

        {resolutionSource === "date" && (
          <>
            <input
              type="datetime-local"
              value={resolutionTarget}
              onChange={(e) => setResolutionTarget(e.target.value)}
              className="w-full bg-bg-surface border border-border rounded-lg px-3 py-2 font-data"
            />
            <label className="flex items-center gap-2 text-sm text-ink-secondary">
              <input
                type="checkbox"
                checked={pollType === "numeric_range"}
                onChange={(e) => setPollType(e.target.checked ? "numeric_range" : "binary")}
              />
              Resolve by BTC price bucket on that date
            </label>
          </>
        )}

        {resolutionSource === "price" && (
          <div className="flex gap-2">
            <select
              value={thresholdComparator}
              onChange={(e) => setThresholdComparator(e.target.value as any)}
              className="bg-bg-surface border border-border rounded-lg px-3 py-2"
            >
              <option value="above">Goes above</option>
              <option value="below">Goes below</option>
            </select>
            <input
              value={thresholdValue}
              onChange={(e) => setThresholdValue(e.target.value)}
              placeholder="e.g. 150000"
              className="flex-1 bg-bg-surface border border-border rounded-lg px-3 py-2 font-data"
            />
          </div>
        )}
      </div>

      <div className="space-y-2">
        <label className="text-xs text-ink-secondary uppercase tracking-wide">
          {isThresholdPool ? "Outcomes (mark the 'true' one)" : isBucketPool ? "Price buckets" : "Options"}
        </label>
        {options.map((opt, i) => (
          <div key={i} className="space-y-1">
            <input
              value={opt.label}
              onChange={(e) => updateOption(i, { label: e.target.value })}
              placeholder={isBucketPool ? "Bucket label, e.g. 100k-105k" : `Option ${i + 1}`}
              className="w-full bg-bg-surface border border-border rounded-lg px-3 py-2"
            />
            {isBucketPool && (
              <div className="flex gap-2">
                <input
                  value={opt.range_min ?? ""}
                  onChange={(e) => updateOption(i, { range_min: e.target.value })}
                  placeholder="Min (blank = open-ended)"
                  className="flex-1 bg-bg-surface border border-border rounded-lg px-3 py-1.5 text-sm font-data"
                />
                <input
                  value={opt.range_max ?? ""}
                  onChange={(e) => updateOption(i, { range_max: e.target.value })}
                  placeholder="Max (blank = open-ended)"
                  className="flex-1 bg-bg-surface border border-border rounded-lg px-3 py-1.5 text-sm font-data"
                />
              </div>
            )}
            {isThresholdPool && (
              <label className="flex items-center gap-2 text-xs text-ink-secondary">
                <input
                  type="radio"
                  name="represents_true"
                  checked={!!opt.represents_true}
                  onChange={() =>
                    setOptions(options.map((o, j) => ({ ...o, represents_true: j === i })))
                  }
                />
                This is the "yes, it happened" outcome
              </label>
            )}
          </div>
        ))}
        {!isThresholdPool && (
          <button onClick={() => setOptions([...options, { label: "" }])} className="text-sm text-accent">
            + Add option
          </button>
        )}
      </div>

      {error && <p className="text-loss text-sm">{error}</p>}

      <button
        onClick={submit}
        disabled={!title || options.filter((o) => o.label).length < 2}
        className="w-full bg-accent text-bg-base font-medium rounded-lg py-3 disabled:opacity-40"
      >
        Create (costs credits — refunded based on engagement)
      </button>
    </div>
  );
}
