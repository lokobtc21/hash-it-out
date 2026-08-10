/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Near-black, slightly warm — not pure black, pairs better with orange
        bg: {
          base: "#0B0B0D",
          surface: "#16171A",
          raised: "#1F2023",
        },
        border: "#2A2B2F",
        // Bitcoin's actual brand orange — the one deliberate accent color
        accent: {
          DEFAULT: "#F7931A",
          dim: "#C9740A",
        },
        win: "#3DDC84",
        loss: "#FF5C5C",
        ink: {
          primary: "#F5F1EA", // warm off-white, not clinical pure white
          secondary: "#9A9A9E",
        },
      },
      fontFamily: {
        // Display: geometric + characterful, used sparingly (logo, headers)
        display: ["Space Grotesk", "sans-serif"],
        // Body: quiet, legible, does not compete with display
        body: ["Inter", "sans-serif"],
        // Data: tabular figures for anything numeric — price, block height,
        // balances, odds. This is the "verify it yourself" typographic cue.
        data: ["IBM Plex Mono", "monospace"],
      },
    },
  },
  plugins: [],
};
