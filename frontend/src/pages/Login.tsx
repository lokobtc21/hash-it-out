import { apiFetch } from "../lib/api";
import { useState } from "react";
import { BitcoinMark } from "../components/BitcoinMark";

declare global {
  interface Window {
    nostr?: {
      getPublicKey(): Promise<string>;
      signEvent(event: {
        kind: number;
        created_at: number;
        tags: string[][];
        content: string;
      }): Promise<{
        id: string;
        pubkey: string;
        created_at: number;
        kind: number;
        tags: string[][];
        content: string;
        sig: string;
      }>;
    };
  }
}

export function Login({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [status, setStatus] = useState<"idle" | "working" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const hasExtension = typeof window !== "undefined" && !!window.nostr;

  async function login() {
    setStatus("working");
    setError(null);
    try {
      const challengeRes = await apiFetch("/auth/nostr/challenge", { method: "POST" });
      const { challenge } = await challengeRes.json<{ challenge: string }>();

      const signedEvent = await window.nostr!.signEvent({
        kind: 27235,
        created_at: Math.floor(Date.now() / 1000),
        tags: [
          ["u", window.location.origin + "/auth/nostr/verify"],
          ["method", "POST"],
          ["challenge", challenge],
        ],
        content: "",
      });

      const verifyRes = await apiFetch("/auth/nostr/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(signedEvent),
      });

      if (!verifyRes.ok) {
        const body = await verifyRes.json();
        throw new Error(body.error ?? "login failed");
      }

      onLoggedIn();
    } catch (e: any) {
      setStatus("error");
      setError(e.message ?? "Something went wrong");
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center bg-bg-base">
      <BitcoinMark className="w-10 h-10 mb-6" />
      <h1 className="font-display text-2xl mb-2">Hash It Out</h1>
      <p className="text-ink-secondary mb-8 max-w-xs">
        Log in with your Nostr identity — no account to create, nothing for us to hold.
      </p>

      {hasExtension ? (
        <button
          onClick={login}
          disabled={status === "working"}
          className="bg-accent text-bg-base font-medium rounded-lg px-8 py-3 disabled:opacity-50"
        >
          {status === "working" ? "Waiting for signature…" : "Log in with Nostr"}
        </button>
      ) : (
        <div className="text-sm text-ink-secondary max-w-xs space-y-3">
          <p>You'll need a Nostr signer extension to log in — it's free and takes a minute. Pick whichever you like:</p>
          <div className="flex flex-col gap-2">
            <a
              href="https://getalby.com"
              target="_blank"
              rel="noreferrer"
              className="text-accent underline"
            >
              Alby (Chrome & Firefox)
            </a>
            <a
              href="https://github.com/fiatjaf/nos2x"
              target="_blank"
              rel="noreferrer"
              className="text-accent underline"
            >
              nos2x (Chrome)
            </a>
            <a
              href="https://github.com/diegogurpegui/nos2x-fox"
              target="_blank"
              rel="noreferrer"
              className="text-accent underline"
            >
              nos2x-fox (Firefox)
            </a>
          </div>
          <p className="text-xs">After installing, refresh this page.</p>
        </div>
      )}

      {error && <p className="text-loss text-sm mt-4">{error}</p>}
    </div>
  );
}
