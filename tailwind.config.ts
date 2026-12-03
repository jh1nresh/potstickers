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
        paper: "#FAF7F2",
        "paper-warm": "#F3EDE3",
        ink: "#161412",
        "ink-muted": "#5C564E",
        "ink-subtle": "#8C8479",
        border: "#E5DDD0",
        terracotta: "#C84B31",
        "terracotta-dark": "#A83B24",
        "terracotta-soft": "#FBF0EC",
        sage: "#1F6E43",
        "sage-soft": "#EAF5EE",
        amber: "#B45309",
        "amber-soft": "#FEF3E2",
      },
      fontFamily: {
        serif: ['"Iowan Old Style"', '"Palatino Linotype"', "Palatino", "Georgia", "serif"],
        sans: ["ui-sans-serif", "system-ui", "-apple-system", "BlinkMacSystemFont", '"Segoe UI"', "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Monaco", "Consolas", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(22, 20, 18, 0.04), 0 8px 24px -12px rgba(22, 20, 18, 0.08)",
        modal: "0 20px 60px -15px rgba(22, 20, 18, 0.22), 0 4px 16px -4px rgba(22, 20, 18, 0.08)",
      },
    },
  },
  plugins: [],
};

export default config;
