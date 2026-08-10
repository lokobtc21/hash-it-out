import { apiFetch } from "../lib/api";
import { useEffect, useState } from "react";
import { BitcoinMark } from "../components/BitcoinMark";
import { connectBunker, type SignedNostrEvent, type UnsignedNostrEvent } from "../lib/nip46";
import { signWithNsec } from "../lib/nsec";

declare global {
  interface Window {
    nostr?: {
      getPublicKey(): Promise<string>;
      signEvent(event: UnsignedNostrEvent): Promise<SignedNostrEvent>;
    };
  }
}

export function Login({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [status, setStatus] = useState<"idle" | "working" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [showBunkerInput, setShowBunkerInput] = useState(false);
  const [bunkerInput, setBunkerInput] = useState("");
  const [showNsecInput, setShowNsecInput] = useState(false);
  const [nsecInput, setNsecInput] = useState("");

  // Extensions like Alby, nos2x, or NostrKey can inject window.nostr
  // after the page has already loaded (e.g. the user installs it, or
  // enables it for this site, then comes back to this tab) — so this
  // keeps checking for a few seconds instead of only checking once.
  const [hasExtension, setHasExtension] = useState(
    typeof window !== "undefined" && !!window.nostr
  );
  useEffect(() => {
    if (hasExtension) return;
    const check = () => setHasExtension(!!window.nostr);
    const interval = setInterval(check, 1000);
    window.addEventListener("focus", check);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", check);
    };
  }, [hasExtension]);

  // Shared by every login method: gets a challenge from the backend, has
  // the given signer sign it, and sends it back for verification. Only
  // the "how do we get a signature" part differs between an extension,
  // a remote bunker signer, or a pasted nsec.
  async function loginWithSigner(signEvent: (event: UnsignedNostrEvent) => Promise<SignedNostrEvent>) {
    setStatus("working");
    setError(null);
    try {
      const challengeRes = await apiFetch("/auth/nostr/challenge", { method: "POST" });
      const { challenge } = await challengeRes.json<{ challenge: string }>();

      const signedEvent = await signEvent({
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

  function loginWithExtension() {
    loginWithSigner((event) => window.nostr!.signEvent(event));
  }

  async function loginWithBunker() {
    if (!bunkerInput.trim()) {
      setError("Paste a bunker connection string first.");
      setStatus("error");
      return;
    }
    setStatus("working");
    setError(null);
    try {
      const { signEvent } = await connectBunker(bunkerInput);
      await loginWithSigner(signEvent);
    } catch (e: any) {
      setStatus("error");
      setError(e.message ?? "Couldn't connect to that signer.");
    }
  }

  async function loginWithNsec() {
    if (!nsecInput.trim()) {
      setError("Paste your nsec first.");
      setStatus("error");
      return;
    }
    await loginWithSigner((event) => Promise.resolve(signWithNsec(nsecInput, event)));
    setNsecInput("");
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center bg-bg-base">
      <BitcoinMark className="w-10 h-10 mb-6" />
      <h1 className="font-display text-2xl mb-2">Hash It Out</h1>
      <p className="text-ink-secondary mb-8 max-w-xs">
        Log in with your Nostr identity — no account to create, nothing for us to hold.
      </p>

      {hasExtension && (
        <button
          onClick={loginWithExtension}
          disabled={status === "working"}
          className="bg-accent text-bg-base font-medium rounded-lg px-8 py-3 disabled:opacity-50 mb-6"
        >
          {status === "working" ? "Waiting for signature…" : "Log in with Nostr"}
        </button>
      )}

      {!hasExtension && (
        <div className="text-sm text-ink-secondary max-w-xs space-y-3 mb-6">
          <p>Install a signer extension — it's free and takes a minute:</p>
          <div className="flex flex-col gap-2">
            <a href="https://getalby.com" target="_blank" rel="noreferrer" className="text-accent underline">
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
            <a
              href="https://apps.apple.com/us/app/nostrkey-web-extension/id6759624317"
              target="_blank"
              rel="noreferrer"
              className="text-accent underline"
            >
              NostrKey (Safari — iPhone, iPad & Mac)
            </a>
          </div>
          <p className="text-xs">After installing (and enabling it for this site, on Safari), come back to this tab — no refresh needed.</p>
        </div>
      )}

      <div className="w-full max-w-xs border-t border-ink-secondary/20 pt-6 space-y-4">
        {!showBunkerInput ? (
          <button onClick={() => setShowBunkerInput(true)} className="text-sm text-accent underline block">
            On mobile? Connect with a signer app instead
          </button>
        ) : (
          <div className="text-left space-y-3">
            <p className="text-sm text-ink-secondary">
              Open{" "}
              <a href="https://nsec.app" target="_blank" rel="noreferrer" className="text-accent underline">
                nsec.app
              </a>{" "}
              (Android or iPhone) or{" "}
              <a
                href="https://github.com/greenart7c3/Amber"
                target="_blank"
                rel="noreferrer"
                className="text-accent underline"
              >
                Amber
              </a>{" "}
              (Android), copy your bunker:// connection string, and paste it below.
            </p>
            <input
              type="text"
              value={bunkerInput}
              onChange={(e) => setBunkerInput(e.target.value)}
              placeholder="bunker://..."
              className="w-full rounded-lg border border-ink-secondary/30 bg-transparent px-3 py-2 text-sm"
            />
            <button
              onClick={loginWithBunker}
              disabled={status === "working"}
              className="w-full bg-accent text-bg-base font-medium rounded-lg px-6 py-2.5 disabled:opacity-50"
            >
              {status === "working" ? "Connecting…" : "Connect"}
            </button>
          </div>
        )}

        {!showNsecInput ? (
          <button onClick={() => setShowNsecInput(true)} className="text-xs text-ink-secondary underline block">
            Advanced: paste a private key instead
          </button>
        ) : (
          <div className="text-left space-y-2">
            <p className="text-xs text-ink-secondary">
              This signs locally in your browser and is never sent anywhere as-is — but it's
              the least secure option here, since your key briefly exists in this tab. Prefer
              an extension or signer app above when you can.
            </p>
            <input
              type="password"
              value={nsecInput}
              onChange={(e) => setNsecInput(e.target.value)}
              placeholder="nsec1..."
              className="w-full rounded-lg border border-ink-secondary/30 bg-transparent px-3 py-2 text-sm"
            />
            <button
              onClick={loginWithNsec}
              disabled={status === "working"}
              className="w-full border border-ink-secondary/30 rounded-lg px-6 py-2 text-sm disabled:opacity-50"
            >
              {status === "working" ? "Signing…" : "Log in with nsec"}
            </button>
          </div>
        )}
      </div>

      {error && <p className="text-loss text-sm mt-4">{error}</p>}
    </div>
  );
}
