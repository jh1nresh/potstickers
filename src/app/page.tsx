import Link from "next/link";
import { CancelFlowWidget } from "@/components/CancelFlowWidget";
import { PotstickersLogo } from "@/components/Logo";
import { SavingsCalculator } from "@/components/SavingsCalculator";
import { getDashboardMetrics, getDefaultProject } from "@/lib/db";
import { formatCurrencyCents } from "@/lib/retention";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const project = getDefaultProject();
  const metrics = getDashboardMetrics(project.id);

  return (
    <div className="min-h-screen bg-paper text-ink">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-border/80 bg-paper/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5 sm:px-8">
          <Link href="/" className="focus:outline-none">
            <PotstickersLogo />
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-medium text-ink-muted md:flex">
            <a href="#compare" className="transition hover:text-ink">
              vs Churnkey
            </a>
            <a href="#architecture" className="transition hover:text-ink">
              How it works
            </a>
            <a href="#pricing" className="transition hover:text-ink">
              Open-Core Pricing
            </a>
            <Link href="/widget" className="transition hover:text-ink">
              Widget Demo
            </Link>
          </nav>

          <div className="flex items-center gap-2.5">
            <a
              href="https://github.com/jh1nresh/potstickers"
              target="_blank"
              rel="noreferrer"
              className="hidden rounded-lg border border-border bg-white px-3.5 py-2 text-xs font-semibold text-ink transition hover:border-ink/30 sm:inline-flex items-center gap-1.5"
            >
              <span>AGPL-3.0</span>
              <span className="text-ink-subtle">·</span>
              <span>GitHub</span>
            </a>
            <Link
              href="/dashboard"
              className="rounded-lg bg-ink px-4 py-2 text-xs font-semibold text-paper transition hover:bg-ink/90"
            >
              Founder Dashboard →
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section with Live Interactive Cancel Flow */}
      <section className="editorial-grid border-b border-border">
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-start gap-12 px-5 py-14 sm:px-8 lg:grid-cols-12 lg:py-20">
          {/* Left Editorial Pitch */}
          <div className="lg:col-span-6 lg:pt-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-terracotta/25 bg-terracotta-soft px-3.5 py-1 text-xs font-semibold text-terracotta-dark">
              <span className="h-1.5 w-1.5 rounded-full bg-terracotta" />
              Open-Source Churnkey Alternative · Built for Stripe
            </div>

            <h1 className="mt-6 font-serif text-4xl font-semibold leading-[1.08] tracking-tight text-ink sm:text-5xl lg:text-[54px]">
              Stop paying $250/mo to keep your own customers.
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-muted sm:text-lg">
              Drop in a Stripe cancel flow, serve rule-based retention offers, and
              recover failed payments with idempotent dunning — self-hosted free
              in 60 seconds, or managed Cloud Pro for{" "}
              <span className="font-semibold text-ink">$29/mo flat</span>.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/dashboard"
                className="rounded-xl bg-terracotta px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-terracotta-dark"
              >
                Open Founder Dashboard
              </Link>
              <Link
                href="/widget"
                className="rounded-xl border border-border bg-white px-5 py-3 text-sm font-semibold text-ink transition hover:border-ink/30"
              >
                Launch Fullscreen Widget
              </Link>
            </div>

            {/* Real Live Database Proof Strip */}
            <div className="mt-10 grid grid-cols-3 gap-3 border-t border-border pt-6">
              <div>
                <div className="font-mono text-2xl font-bold text-ink tabular-nums">
                  {formatCurrencyCents(metrics.savedMrrCents)}
                </div>
                <div className="mt-0.5 text-xs text-ink-muted">
                  Live Saved MRR
                </div>
              </div>
              <div>
                <div className="font-mono text-2xl font-bold text-sage tabular-nums">
                  {metrics.saveRatePercent}%
                </div>
                <div className="mt-0.5 text-xs text-ink-muted">
                  Cancel Save Rate
                </div>
              </div>
              <div>
                <div className="font-mono text-2xl font-bold text-ink tabular-nums">
                  {formatCurrencyCents(metrics.recoveredDunningCents)}
                </div>
                <div className="mt-0.5 text-xs text-ink-muted">
                  Dunning Recovered
                </div>
              </div>
            </div>

            <p className="mt-3 text-xs text-ink-subtle">
              ↑ Real numbers from this instance&apos;s SQLite DB. Try the cancel flow on
              the right — accepting an offer updates your dashboard immediately.
            </p>
          </div>

          {/* Right Live Interactive Widget */}
          <div className="lg:col-span-6">
            <div className="mb-2.5 flex items-center justify-between px-1">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Live Interactive Preview · Real API + SQLite
              </span>
              <span className="rounded-full border border-sage/30 bg-sage-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-sage">
                Try clicking a reason →
              </span>
            </div>
            <CancelFlowWidget
              apiKey={project.public_key}
              customerId="cus_hero_preview"
              customerEmail="maya@northstarlabs.io"
              subscriptionId="sub_1QHeroPreview"
              planName="Growth Plan"
              mrrCents={19900}
              compact
            />
          </div>
        </div>
      </section>

      {/* Bill Comparison vs Churnkey */}
      <section id="compare" className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
        <SavingsCalculator />

        <div className="mt-8 overflow-hidden rounded-2xl border border-border bg-white shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-paper-warm/70 text-xs uppercase tracking-wider text-ink-muted">
                  <th className="px-6 py-4 font-semibold">Capability</th>
                  <th className="px-6 py-4 font-semibold">Churnkey</th>
                  <th className="px-6 py-4 font-semibold text-terracotta-dark">
                    Potstickers Self-Host
                  </th>
                  <th className="px-6 py-4 font-semibold text-ink">
                    Potstickers Cloud Pro
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/80">
                <tr>
                  <td className="px-6 py-3.5 font-medium text-ink">Monthly price</td>
                  <td className="px-6 py-3.5 font-mono text-ink-muted">$250 – $850+/mo</td>
                  <td className="px-6 py-3.5 font-mono font-semibold text-sage">$0 forever</td>
                  <td className="px-6 py-3.5 font-mono font-semibold text-ink">$29/mo flat</td>
                </tr>
                <tr>
                  <td className="px-6 py-3.5 font-medium text-ink">Revenue-share tax</td>
                  <td className="px-6 py-3.5 text-ink-muted">Scales with MRR</td>
                  <td className="px-6 py-3.5 font-semibold text-sage">0%</td>
                  <td className="px-6 py-3.5 font-semibold text-sage">0%</td>
                </tr>
                <tr>
                  <td className="px-6 py-3.5 font-medium text-ink">
                    Drop-in Stripe cancel modal &amp; coupons
                  </td>
                  <td className="px-6 py-3.5 text-ink-muted">Included</td>
                  <td className="px-6 py-3.5 text-ink">Included (`/embed.js`)</td>
                  <td className="px-6 py-3.5 text-ink">Included (Global CDN)</td>
                </tr>
                <tr>
                  <td className="px-6 py-3.5 font-medium text-ink">
                    HMAC-verified idempotent dunning
                  </td>
                  <td className="px-6 py-3.5 text-ink-muted">Included</td>
                  <td className="px-6 py-3.5 text-ink">Included (Resend / SMTP)</td>
                  <td className="px-6 py-3.5 text-ink">Included + Managed Mail</td>
                </tr>
                <tr>
                  <td className="px-6 py-3.5 font-medium text-ink">
                    Source code &amp; data ownership
                  </td>
                  <td className="px-6 py-3.5 text-ink-muted">Proprietary SaaS</td>
                  <td className="px-6 py-3.5 font-semibold text-ink">AGPL-3.0 · Your DB</td>
                  <td className="px-6 py-3.5 text-ink">Open Core · Export anytime</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Architecture / 3 Core Pillars */}
      <section
        id="architecture"
        className="border-y border-border bg-paper-warm/50 py-16 sm:py-20"
      >
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="max-w-2xl">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-terracotta">
              Engineered for Reliability
            </span>
            <h2 className="mt-2 font-serif text-3xl font-semibold text-ink sm:text-4xl">
              Three retention loops, zero black-box magic.
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="rounded-2xl border border-border bg-white p-6 shadow-card">
              <div className="font-mono text-xs font-semibold text-terracotta">01 / CANCEL FLOW</div>
              <h3 className="mt-2 font-serif text-xl font-semibold text-ink">
                1-Line Drop-In Modal
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                Load <code className="rounded bg-paper-warm px-1.5 py-0.5 font-mono text-xs text-ink">/embed.js</code>{" "}
                on your billing page. Capture structured exit reasons before a user ever hits Stripe cancel.
              </p>
              <pre className="mt-4 overflow-x-auto rounded-xl bg-ink p-3.5 font-mono text-[11px] leading-relaxed text-paper">
{`Potstickers.openCancelFlow({
  apiKey: "${project.public_key}",
  subscriptionId: sub.id,
  mrrCents: 19900,
});`}
              </pre>
            </div>

            <div className="rounded-2xl border border-border bg-white p-6 shadow-card">
              <div className="font-mono text-xs font-semibold text-terracotta">02 / OFFER RULES</div>
              <h3 className="mt-2 font-serif text-xl font-semibold text-ink">
                Real Stripe Coupons &amp; Pauses
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                Map each exit reason to a targeted save offer: repeating Stripe coupons (e.g., 30% off 3 months), billing pause, plan downgrade, or founder credit.
              </p>
              <div className="mt-4 space-y-2 rounded-xl border border-border bg-paper p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-ink-muted">Too expensive</span>
                  <span className="rounded bg-terracotta-soft px-2 py-0.5 font-mono font-semibold text-terracotta-dark">
                    30% off · 3mo
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-ink-muted">Temporary break</span>
                  <span className="rounded bg-sage-soft px-2 py-0.5 font-mono font-semibold text-sage">
                    Pause · 1mo
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-ink-muted">Other reason</span>
                  <span className="rounded bg-amber-soft px-2 py-0.5 font-mono font-semibold text-amber">
                    Starter $19/mo
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-white p-6 shadow-card">
              <div className="font-mono text-xs font-semibold text-terracotta">03 / DUNNING</div>
              <h3 className="mt-2 font-serif text-xl font-semibold text-ink">
                Idempotent Failed-Payment Recovery
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                Verifies Stripe <code className="rounded bg-paper-warm px-1.5 py-0.5 font-mono text-xs text-ink">stripe-signature</code>{" "}
                HMACs, deduplicates webhook replays by event ID, and runs a 3-step Day 0 / Day 3 / Day 7 recovery sequence via Resend or SMTP.
              </p>
              <div className="mt-4 space-y-1.5 rounded-xl border border-border bg-paper p-3.5 font-mono text-[11px] text-ink-muted">
                <div className="flex justify-between">
                  <span>invoice.payment_failed</span>
                  <span className="text-terracotta-dark">→ Day 0 Mail</span>
                </div>
                <div className="flex justify-between">
                  <span>replay same evt_id</span>
                  <span className="text-ink-subtle">→ 0 dupes</span>
                </div>
                <div className="flex justify-between">
                  <span>invoice.paid</span>
                  <span className="text-sage">→ MRR Recovered</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Open-Core Pricing Section */}
      <section id="pricing" className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
        <div className="text-center max-w-2xl mx-auto">
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-terracotta">
            Open-Core Commercial Model
          </span>
          <h2 className="mt-2 font-serif text-3xl font-semibold text-ink sm:text-4xl">
            Free to self-host. Honest flat pricing in the cloud.
          </h2>
          <p className="mt-3 text-sm text-ink-muted">
            No &ldquo;contact sales&rdquo; gates on core retention features. No percentage cut of the revenue you save.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          {/* Tier 1: Self-Host */}
          <div className="flex flex-col justify-between rounded-2xl border border-border bg-white p-7 shadow-card">
            <div>
              <div className="font-mono text-xs font-semibold uppercase tracking-wider text-sage">
                Community · AGPL-3.0
              </div>
              <h3 className="mt-2 font-serif text-2xl font-semibold text-ink">Self-Hosted</h3>
              <div className="mt-4 flex items-baseline gap-1">
                <span className="font-mono text-4xl font-bold text-ink">$0</span>
                <span className="text-sm text-ink-muted">/ forever</span>
              </div>
              <p className="mt-3 text-sm text-ink-muted">
                Deploy on your own VPS, Fly.io, Railway, or Docker host in under a minute.
              </p>
              <ul className="mt-6 space-y-2.5 text-sm text-ink-muted">
                <li>✓ Unlimited cancel sessions &amp; offers</li>
                <li>✓ Real Stripe coupons, pauses &amp; downgrades</li>
                <li>✓ HMAC-verified dunning + Resend/SMTP</li>
                <li>✓ Zero-config SQLite + PostgreSQL schema</li>
                <li>✓ Full source code under AGPL-3.0</li>
              </ul>
            </div>
            <Link
              href="/dashboard"
              className="mt-8 block w-full rounded-xl border border-ink bg-white py-2.5 text-center text-sm font-semibold text-ink transition hover:bg-ink hover:text-paper"
            >
              Launch Local Dashboard
            </Link>
          </div>

          {/* Tier 2: Cloud Pro */}
          <div className="flex flex-col justify-between rounded-2xl border-2 border-terracotta bg-white p-7 shadow-modal relative">
            <div className="absolute -top-3 right-6 rounded-full bg-terracotta px-3 py-0.5 font-mono text-[11px] font-semibold text-white">
              MOST POPULAR · 88% LESS THAN CHURNKEY
            </div>
            <div>
              <div className="font-mono text-xs font-semibold uppercase tracking-wider text-terracotta">
                Managed Cloud
              </div>
              <h3 className="mt-2 font-serif text-2xl font-semibold text-ink">Cloud Pro</h3>
              <div className="mt-4 flex items-baseline gap-1">
                <span className="font-mono text-4xl font-bold text-ink">$29</span>
                <span className="text-sm text-ink-muted">/ month flat</span>
              </div>
              <p className="mt-3 text-sm text-ink-muted">
                Zero server maintenance, managed Postgres, high-deliverability dunning mail, and zero revenue tax.
              </p>
              <ul className="mt-6 space-y-2.5 text-sm text-ink-muted">
                <li>✓ Everything in Self-Hosted</li>
                <li>✓ Managed edge CDN for `/embed.js`</li>
                <li>✓ Managed Resend dunning deliverability</li>
                <li>✓ Custom domain &amp; white-label widget</li>
                <li>✓ Daily backups + Slack recovery alerts</li>
              </ul>
            </div>
            <Link
              href="/dashboard?tab=install"
              className="mt-8 block w-full rounded-xl bg-terracotta py-2.5 text-center text-sm font-semibold text-white transition hover:bg-terracotta-dark"
            >
              Start Cloud Pro Trial
            </Link>
          </div>

          {/* Tier 3: Enterprise */}
          <div className="flex flex-col justify-between rounded-2xl border border-border bg-paper-warm/50 p-7 shadow-card">
            <div>
              <div className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Enterprise (`ee/`)
              </div>
              <h3 className="mt-2 font-serif text-2xl font-semibold text-ink">Enterprise</h3>
              <div className="mt-4 flex items-baseline gap-1">
                <span className="font-mono text-4xl font-bold text-ink">$199</span>
                <span className="text-sm text-ink-muted">/ month</span>
              </div>
              <p className="mt-3 text-sm text-ink-muted">
                Commercial license for high-scale teams running multiple Stripe accounts or strict compliance.
              </p>
              <ul className="mt-6 space-y-2.5 text-sm text-ink-muted">
                <li>✓ SAML 2.0 / OIDC SSO (`ee/sso.ts`)</li>
                <li>✓ Multi-workspace RBAC (`ee/workspaces.ts`)</li>
                <li>✓ A/B offer experiments (`ee/experiments.ts`)</li>
                <li>✓ Commercial license exemption (non-AGPL)</li>
                <li>✓ Dedicated onboarding &amp; SLA</li>
              </ul>
            </div>
            <Link
              href="/dashboard"
              className="mt-8 block w-full rounded-xl border border-border bg-white py-2.5 text-center text-sm font-semibold text-ink transition hover:border-ink/40"
            >
              Inspect EE Architecture
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border bg-paper-warm/40 py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 text-xs text-ink-muted sm:flex-row sm:px-8">
          <div className="flex items-center gap-3">
            <PotstickersLogo size={22} />
            <span className="text-ink-subtle">·</span>
            <span>Open-source Stripe retention &amp; dunning (AGPL-3.0)</span>
          </div>
          <div className="flex items-center gap-5 font-medium">
            <Link href="/dashboard" className="hover:text-ink">
              Dashboard
            </Link>
            <Link href="/widget" className="hover:text-ink">
              Widget
            </Link>
            <a href="/embed.js" className="hover:text-ink">
              embed.js
            </a>
            <a
              href="https://github.com/jh1nresh/potstickers"
              target="_blank"
              rel="noreferrer"
              className="hover:text-ink"
            >
              GitHub
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
