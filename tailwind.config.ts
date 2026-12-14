import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        terminal: {
          bg: "#090D16",
          surface: "#0F1624",
          elevated: "#141D30",
          border: "rgba(148, 163, 184, 0.14)",
        },
        solana: {
          green: "#14F195",
          purple: "#9945FF",
          cyan: "#00D1FF",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains-mono)", "ui-monospace", "monospace"],
      },
      boxShadow: {
        glass: "0 16px 40px -16px rgba(0, 0, 0, 0.65), inset 0 1px 0 0 rgba(255, 255, 255, 0.05)",
        "solana-glow": "0 0 24px -6px rgba(20, 241, 149, 0.32)",
      },
    },
  },
  plugins: [],
};

export default config;
