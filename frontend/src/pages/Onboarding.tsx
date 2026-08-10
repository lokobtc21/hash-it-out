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
  const navigate = useNavigate();
  const isLast = step === SLIDES.length - 1;

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center bg-bg-base">
      <BitcoinMark className="w-10 h-10 mb-6" />
      <h1 className="font-display text-2xl mb-2">{SLIDES[step].title}</h1>
      <p className="text-ink-secondary mb-8 max-w-xs">{SLIDES[step].body}</p>

      <button
        onClick={() => (isLast ? navigate("/") : setStep(step + 1))}
        className="bg-accent text-bg-base font-medium rounded-lg px-8 py-3"
      >
        {isLast ? "Let's go" : "Next"}
      </button>

      <div className="flex gap-1.5 mt-6">
        {SLIDES.map((_, i) => (
          <span
            key={i}
            className={`w-1.5 h-1.5 rounded-full ${i === step ? "bg-accent" : "bg-border"}`}
          />
        ))}
      </div>
    </div>
  );
}
