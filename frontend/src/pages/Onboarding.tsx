import { apiFetch } from "../lib/api";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { BitcoinMark } from "../components/BitcoinMark";

const SLIDES = [
  { title: "Welcome to Hash It Out", body: "Predict Bitcoin. Earn credits. Climb the board." },
  {
    title: "Bets are pooled",
    body: "Everyone's stake goes into one pot per side. Guess right, split the other side's pot.",
  },
  {
    title: "You're starting with credits",
    body: "Free to start, more from daily logins and winning bets. Never for sale.",
  },
];

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [handle, setHandle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const isHandleStep = step === SLIDES.length;

  async function finishHandleStep() {
    setError(null);
    if (!handle.trim()) {
      navigate("/"); // skip is fine — they keep the placeholder handle, can change it later in Profile
      return;
    }
    const res = await apiFetch("/users/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ handle: handle.trim() }),
    });
    if (!res.ok) {
      const body = await res.json();
      setError(body.error ?? "Something went wrong");
      return;
    }
    navigate("/");
  }

  if (isHandleStep) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center bg-bg-base">
        <BitcoinMark className="w-10 h-10 mb-6" />
        <h1 className="font-display text-2xl mb-2">Pick a display name</h1>
        <p className="text-ink-secondary mb-6 max-w-xs">
          This is what other people see on leaderboards and comments.
        </p>
        <input
          value={handle}
          onChange={(e) => setHandle(e.target.value)}
          placeholder="e.g. satoshi_stacker"
          className="w-full max-w-xs bg-bg-surface border border-border rounded-lg px-3 py-2 text-center mb-3"
        />
        {error && <p className="text-loss text-sm mb-3">{error}</p>}
        <button
          onClick={finishHandleStep}
          className="bg-accent text-bg-base font-medium rounded-lg px-8 py-3"
        >
          Let's go
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center bg-bg-base">
      <BitcoinMark className="w-10 h-10 mb-6" />
      <h1 className="font-display text-2xl mb-2">{SLIDES[step].title}</h1>
      <p className="text-ink-secondary mb-8 max-w-xs">{SLIDES[step].body}</p>

      <button
        onClick={() => setStep(step + 1)}
        className="bg-accent text-bg-base font-medium rounded-lg px-8 py-3"
      >
        Next
      </button>

      <div className="flex gap-1.5 mt-6">
        {[...SLIDES, {}].map((_, i) => (
          <span
            key={i}
            className={`w-1.5 h-1.5 rounded-full ${i === step ? "bg-accent" : "bg-border"}`}
          />
        ))}
      </div>
    </div>
  );
}
