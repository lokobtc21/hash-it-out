import { apiFetch } from "../lib/api";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

type Group = { id: string; name: string; visibility: string };

export function Groups() {
  const [mine, setMine] = useState<Group[]>([]);
  const [discover, setDiscover] = useState<Group[]>([]);

  useEffect(() => {
    apiFetch("/groups/mine").then((r) => r.json()).then((d) => setMine(d.groups ?? []));
    apiFetch("/groups").then((r) => r.json()).then((d) => setDiscover(d.groups ?? []));
  }, []);

  return (
    <div className="px-4 py-4 space-y-6">
      <h1 className="font-display text-xl">Groups</h1>

      <section>
        <h2 className="text-xs text-ink-secondary uppercase tracking-wide mb-2">My groups</h2>
        {mine.length === 0 ? (
          <p className="text-ink-secondary text-sm">You haven't joined a group yet.</p>
        ) : (
          <div className="space-y-2">
            {mine.map((g) => (
              <Link
                key={g.id}
                to={`/groups/${g.id}`}
                className="block bg-bg-surface border border-border rounded-xl px-3 py-2 hover:border-accent/50 transition-colors"
              >
                {g.name}
              </Link>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="text-xs text-ink-secondary uppercase tracking-wide mb-2">Discover</h2>
        <div className="space-y-2">
          {discover.map((g) => (
            <Link
              key={g.id}
              to={`/groups/${g.id}`}
              className="flex items-center justify-between bg-bg-surface border border-border rounded-xl px-3 py-2 hover:border-accent/50 transition-colors"
            >
              <span>{g.name}</span>
              <span className="text-xs text-ink-secondary capitalize">{g.visibility}</span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
