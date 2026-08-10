import { apiFetch } from "../lib/api";
import { useEffect, useState } from "react";

type StatusResponse = {
  healthy: boolean;
  sources: {
    mempool?: { ok: boolean; value?: number };
    price?: { ok: boolean; value?: number };
  };
};

const POLL_INTERVAL_MS = 5000; // "polling every few seconds" per planning decision

export function useStatus() {
  const [status, setStatus] = useState<StatusResponse | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await apiFetch("/status");
        const data: StatusResponse = await res.json();
        if (!cancelled) setStatus(data);
      } catch {
        if (!cancelled) setStatus((prev) => (prev ? { ...prev, healthy: false } : null));
      }
    }

    poll();
    const id = setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  return status;
}
