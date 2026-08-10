import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/auth": "http://localhost:8787",
      "/pools": "http://localhost:8787",
      "/groups": "http://localhost:8787",
      "/leaderboard": "http://localhost:8787",
      "/mining-market": "http://localhost:8787",
      "/status": "http://localhost:8787",
    },
  },
});
