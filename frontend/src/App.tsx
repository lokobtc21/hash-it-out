import { apiFetch } from "./lib/api";
import { useEffect, useState } from "react";
import { Routes, Route, useLocation, useNavigate } from "react-router-dom";
import { TopBar } from "./components/TopBar";
import { BottomNav } from "./components/BottomNav";
import { LoadingScreen } from "./components/LoadingScreen";
import { Login } from "./pages/Login";
import { Home } from "./pages/Home";
import { PoolDetail } from "./pages/PoolDetail";
import { Create } from "./pages/Create";
import { Leaderboard } from "./pages/Leaderboard";
import { Profile } from "./pages/Profile";
import { Groups } from "./pages/Groups";
import { GroupDetail } from "./pages/GroupDetail";
import { Onboarding } from "./pages/Onboarding";

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const [authState, setAuthState] = useState<"checking" | "loggedOut" | "loggedIn">("checking");

  async function checkAuth() {
    try {
      const res = await apiFetch("/users/me");
      setAuthState(res.ok ? "loggedIn" : "loggedOut");
    } catch {
      setAuthState("loggedOut");
    }
  }

  useEffect(() => {
    checkAuth();
  }, []);

  if (authState === "checking") return <LoadingScreen />;

  if (authState === "loggedOut") {
    return (
      <Login
        onLoggedIn={() => {
          setAuthState("loggedIn");
          navigate("/onboarding");
        }}
      />
    );
  }

  const isOnboarding = location.pathname === "/onboarding";
  if (isOnboarding) {
    return (
      <Routes>
        <Route path="/onboarding" element={<Onboarding />} />
      </Routes>
    );
  }

  return (
    <div className="min-h-screen pb-20">
      <TopBar />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/pools/:id" element={<PoolDetail />} />
          <Route path="/create" element={<Create />} />
          <Route path="/leaderboard" element={<Leaderboard />} />
          <Route path="/groups" element={<Groups />} />
          <Route path="/groups/:id" element={<GroupDetail />} />
          <Route path="/profile" element={<Profile />} />
        </Routes>
      </main>
      <BottomNav />
    </div>
  );
}
