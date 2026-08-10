import { NavLink, useNavigate } from "react-router-dom";
import { BitcoinMark } from "./BitcoinMark";

const tabs = [
  { to: "/", label: "Home", icon: "home" },
  { to: "/groups", label: "Groups", icon: "groups" },
  { to: "/leaderboard", label: "Leaderboard", icon: "leaderboard" },
  { to: "/profile", label: "Profile", icon: "profile" },
];

function TabIcon({ kind }: { kind: string }) {
  if (kind === "home") return <BitcoinMark className="w-5 h-5" />;
  // Simple, consistent line-icon placeholders for the rest — swap for a
  // real icon set (e.g. lucide-react) when wiring this up for real.
  return <span className="w-5 h-5 rounded-full border border-current" />;
}

export function BottomNav() {
  const navigate = useNavigate();

  return (
    <nav className="fixed bottom-0 inset-x-0 z-20 bg-bg-surface border-t border-border">
      <div className="flex items-center justify-around h-16 relative">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={({ isActive }) =>
              `flex flex-col items-center gap-1 text-xs ${
                isActive ? "text-accent" : "text-ink-secondary"
              }`
            }
          >
            <TabIcon kind={tab.icon} />
            {tab.label}
          </NavLink>
        ))}

        {/* Floating create button — deliberately not a 5th tab */}
        <button
          onClick={() => navigate("/create")}
          aria-label="Create a poll or bet"
          className="absolute -top-6 left-1/2 -translate-x-1/2 w-12 h-12 rounded-full bg-accent text-bg-base text-2xl font-display flex items-center justify-center shadow-lg shadow-accent/30 active:scale-95 transition-transform"
        >
          +
        </button>
      </div>
    </nav>
  );
}
