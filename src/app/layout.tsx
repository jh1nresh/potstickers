import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Potstickers — Open-Source Churnkey Alternative for Stripe Retention",
  description:
    "Drop-in Stripe cancel flows, dynamic retention offers, and failed-payment dunning recovery. Self-host free under AGPL-3.0 or run Cloud Pro for $29/mo.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-paper text-ink font-sans selection:bg-terracotta-soft selection:text-terracotta-dark">
        {children}
      </body>
    </html>
  );
}
