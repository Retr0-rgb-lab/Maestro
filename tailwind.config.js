/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: "#05080F",
        "obsidian-deep": "#0A101D",
        "stark-cyan": "#38E8FF",
        "arc-amber": "#FFB020",
        "signal-crimson": "#FF3B5C",
        "mist-white": "#F0F6FC",
        "slate-secondary": "#8B9DB5",
      },
    },
  },
  plugins: [],
};
