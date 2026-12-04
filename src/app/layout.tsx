import type { Metadata, Viewport } from "next";
import { Instrument_Sans, JetBrains_Mono, Newsreader } from "next/font/google";
import "./globals.css";

const instrumentSans = Instrument_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-instrument-sans", display: "swap" });
const newsreader = Newsreader({ subsets: ["latin"], weight: ["400", "500"], style: ["normal"], variable: "--font-newsreader", display: "swap" });
const jetbrainsMono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-jetbrains-mono", display: "swap" });

export const metadata: Metadata = {
  title: "Potstickers — Stripe cancel flows and failed-payment recovery",
  description:
    "Drop-in Stripe cancel flows, rule-based retention offers, and idempotent failed-payment recovery. Self-host free under AGPL-3.0 or run Cloud Pro for $29/mo flat.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F7F4EE",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${instrumentSans.variable} ${newsreader.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-[100dvh] bg-stone-page text-stone-ink font-sans antialiased selection:bg-terracotta-soft selection:text-terracotta">
        {children}
      </body>
    </html>
  );
}
