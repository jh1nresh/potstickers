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
        // Warm stoneware ramp (landing page)
        stone: {
          page: "#F7F4EE",
          card: "#FDFBF7",
          raised: "#EFE9DF",
          ink: "#1F1B16",
          secondary: "#5E554A",
          muted: "#7B7266",
          hairline: "rgba(31, 27, 22, 0.08)",
          "hairline-strong": "rgba(31, 27, 22, 0.14)",
        },
        // Graphite Light ramp (dashboard & widget app surfaces)
        app: {
          page: "#FAFAFA",
          sidebar: "#F4F4F5",
          card: "#FFFFFF",
          raised: "#F4F4F5",
          ink: "#171717",
          secondary: "#525252",
          muted: "#737373",
          hairline: "rgba(23, 23, 23, 0.08)",
          "hairline-strong": "rgba(23, 23, 23, 0.14)",
        },
        // Roasted terracotta accent (white text contrast > 5.2:1)
        terracotta: {
          DEFAULT: "#B84426",
          hover: "#9F391E",
          soft: "#F7ECE8",
        },
        // Muted semantic roles
        positive: {
          DEFAULT: "#16A34A",
          soft: "#EFFAF3",
        },
        negative: {
          DEFAULT: "#DC2626",
          soft: "#FEF2F2",
        },
      },
      fontFamily: {
        sans: [
          "var(--font-instrument-sans)",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
        serif: ["var(--font-newsreader)", "Georgia", "serif"],
        mono: [
          "var(--font-jetbrains-mono)",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "monospace",
        ],
      },
      transitionTimingFunction: {
        unslop: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      boxShadow: {
        "surface-sm": "0 1px 2px rgba(0, 0, 0, 0.05)",
        "surface-float": "0 8px 24px rgba(31, 27, 22, 0.06)",
        "app-card": "0 1px 2px rgba(0, 0, 0, 0.04)",
      },
    },
  },
  plugins: [],
};

export default config;
