// In local development, Vite's dev server proxies relative paths like
// "/status" straight to the backend (see vite.config.ts), so no base URL
// is needed. Once deployed as a static site, there's no proxy anymore —
// requests need the backend's full address, or they go nowhere.
const API_BASE = import.meta.env.DEV
  ? ""
  : import.meta.env.VITE_API_URL || "https://hash-it-out.lokobtc21.workers.dev";

export function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${API_BASE}${path}`, init);
}
