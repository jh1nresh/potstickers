import Link from "next/link";
import { ArrowRight, Check, Layers, MailCheck, SlidersHorizontal } from "lucide-react";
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
    <div className="min-h-screen bg-stone-page text-stone-ink">
      {/* Quiet Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-stone-hairline bg-stone-page/90 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1160px] items-center justify-between px-6 sm:px-8">
          <div className="flex items-center gap-10">
            <Link
              href="/"
              className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/35 rounded-[6px]"
            >
              <PotstickersLogo />
            </Link>

            <nav
              aria-label="Primary"
              className="hidden items-center gap-7 text-[14px] text-stone-secondary md:flex"
            >
              <a
                href="#compare"
                className="transition-colors duration-150 ease-unslop hover:text-stone-ink"
              >
                Compare
              </a>
              <a
                href="#architecture"
                className="transition-colors duration-150 ease-unslop hover:text-stone-ink"
              >
                How it works
              </a>
              <a
                href="#pricing"
                className="transition-colors duration-150 ease-unslop hover:text-stone-ink"
              >
                Pricing
              </a>
              <Link
                href="/widget"
                className="transition-colors duration-150 ease-unslop hover:text-stone-ink"
              >
                Widget
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-5">
            <a
              href="https://github.com/jh1nresh/potstickers"
              target="_blank"
              rel="noreferrer"
              className="hidden text-[14px] text-stone-secondary transition-colors duration-150 ease-unslop hover:text-stone-ink sm:inline-block"
            >
              GitHub
            </a>
            <Link
              href="/dashboard"
              className="inline-flex h-[34px] items-center rounded-[8px] bg-stone-ink px-4 text-[13px] font-medium text-stone-card transition-[background-color,transform] duration-150 ease-unslop hover:bg-stone-ink/90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/35"
            >
              Dashboard
            </Link>
          </div>
        </div>
      </header>

      {/* Scene Hero + Rising Live Interactive Cancel Flow */}
      <section className="relative overflow-hidden border-b border-stone-hairline">
        {/* Subscription retention payment cards scene anchored right with seamless stone fades */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[500px] select-none sm:h-[540px]"
        >
          <div className="relative mx-auto h-full max-w-[1440px]">
            <div className="absolute right-0 top-0 h-full w-full max-w-[968px] lg:right-8">
              <img
                src="/images/hero-scene.webp"
                alt="Matte ivory and terracotta payment cards clipped together with a brass retention clasp and perforated offer coupon on warm linen"
                fetchPriority="high"
                width={1376}
                height={768}
                className="h-full w-full object-cover object-right opacity-25 md:opacity-50 lg:object-center lg:opacity-100"
              />
              {/* Left calm fade for headline legibility and seamless left edge */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(90deg, #F7F4EE 0%, rgba(247,244,238,0.92) 20%, rgba(247,244,238,0) 45%)",
                }}
              />
              {/* Right subtle fade for ultrawide screens */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(270deg, #F7F4EE 0%, rgba(247,244,238,0) 11%)",
                }}
              />
              {/* Top & bottom soft fades so zero rectangular edge exists */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(180deg, #F7F4EE 0%, rgba(247,244,238,0) 16%, rgba(247,244,238,0) 82%, #F7F4EE 100%)",
                }}
              />
            </div>
          </div>
        </div>

        <div className="relative mx-auto max-w-[1160px] px-6 sm:px-8">
          {/* Upper Hero Copy sitting in calm open left two-thirds */}
          <div className="max-w-[640px] pt-16 pb-12 sm:pt-20 lg:pt-[88px] lg:pb-14">
            <h1 className="animate-rise font-serif text-[40px] font-normal leading-[1.04] tracking-[-0.025em] text-stone-ink sm:text-[52px] lg:text-[58px]">
              Stop paying $250/mo to keep your own customers
            </h1>

            <p className="animate-rise-delay-1 mt-5 max-w-[34rem] text-[18px] font-normal leading-[28px] text-stone-secondary">
              Drop-in Stripe cancel flows, rule-based retention offers, and idempotent
              failed-payment recovery — self-hosted free or $29/mo flat
            </p>

            <div className="animate-rise-delay-2 mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/dashboard"
                className="inline-flex h-11 items-center rounded-[8px] bg-terracotta px-5 text-[14px] font-medium text-white shadow-surface-sm transition-[background-color,transform] duration-150 ease-unslop hover:bg-terracotta-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/40"
              >
                Open dashboard
              </Link>
              <Link
                href="/widget"
                className="inline-flex h-11 items-center rounded-[8px] border border-stone-hairline-strong bg-stone-card/90 px-5 text-[14px] font-medium text-stone-ink transition-[background-color,transform] duration-150 ease-unslop hover:bg-stone-card active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/35"
              >
                Launch fullscreen widget
              </Link>
            </div>
          </div>

          {/* Rising Live Product View */}
          <div className="animate-rise-delay-3 pb-20 sm:pb-24">
            <div className="overflow-hidden rounded-[16px] border border-stone-hairline bg-stone-card shadow-surface-float">
              {/* Quiet App Preview Chrome */}
              <div className="flex h-11 items-center justify-between border-b border-stone-hairline bg-stone-page px-5">
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1.5" aria-hidden="true">
                    <span className="h-2 w-2 rounded-full bg-stone-ink/15" />
                    <span className="h-2 w-2 rounded-full bg-stone-ink/15" />
                    <span className="h-2 w-2 rounded-full bg-stone-ink/15" />
                  </span>
                  <span className="text-[13px] font-medium text-stone-secondary">
                    Acme Cloud · Cancel subscription
                  </span>
                </div>
                <span className="font-mono text-[12px] text-stone-muted">
                  Live preview · SQLite
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12">
                {/* Interactive Cancel Flow */}
                <div className="border-b border-stone-hairline lg:col-span-7 lg:border-b-0 lg:border-r">
                  <CancelFlowWidget
                    apiKey={project.public_key}
                    customerId="cus_hero_preview"
                    customerEmail="maya@northstarlabs.io"
                    subscriptionId="sub_1QHeroPreview"
                    planName="Growth Plan"
                    mrrCents={19900}
                    compact
                    frameless
                    surface="stone"
                  />
                </div>

                {/* Live Instance Retention Ledger */}
                <div className="flex flex-col justify-between bg-stone-page/60 p-6 lg:col-span-5">
                  <div>
                    <div className="text-[12px] leading-4 tracking-[0.01em] text-stone-muted">
                      Live instance ledger
                    </div>
                    <p className="mt-1.5 text-[13px] leading-5 text-stone-secondary">
                      Accepting an offer updates SQLite immediately
                    </p>

                    <div className="mt-5 space-y-3">
                      <div className="flex items-baseline justify-between border-b border-stone-hairline pb-3">
                        <span className="text-[13px] text-stone-secondary">Saved MRR</span>
                        <span className="font-mono text-[22px] font-medium leading-none text-terracotta tabular-nums">
                          {formatCurrencyCents(metrics.savedMrrCents)}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between border-b border-stone-hairline pb-3">
                        <span className="text-[13px] text-stone-secondary">Cancel save rate</span>
                        <span className="font-mono text-[22px] font-medium leading-none text-stone-ink tabular-nums">
                          {metrics.saveRatePercent}%
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between">
                        <span className="text-[13px] text-stone-secondary">
                          Dunning recovered
                        </span>
                        <span className="font-mono text-[22px] font-medium leading-none text-stone-ink tabular-nums">
                          {formatCurrencyCents(metrics.recoveredDunningCents)}
                        </span>
                      </div>
                    </div>

                    {/* Signature 1px dashed terracotta receipt-perforation rule */}
                    <div className="mt-6 receipt-rule pt-5">
                      <div className="text-[12px] leading-4 tracking-[0.01em] text-stone-muted">
                        Configured save offers
                      </div>
                      <div className="mt-3 space-y-2.5 text-[13px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-stone-secondary">Too expensive</span>
                          <span className="font-mono text-[12px] text-stone-ink tabular-nums">
                            30% off · 3 mo
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-stone-secondary">Temporary break</span>
                          <span className="font-mono text-[12px] text-stone-ink tabular-nums">
                            Pause · 1 mo
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-stone-secondary">Other reason</span>
                          <span className="font-mono text-[12px] text-stone-ink tabular-nums">
                            Starter Lite · $19/mo
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 border-t border-stone-hairline pt-4">
                    <Link
                      href="/dashboard"
                      className="inline-flex items-center gap-2 text-[13px] font-medium text-stone-ink transition-colors duration-150 ease-unslop hover:text-terracotta"
                    >
                      <span>Inspect full dashboard</span>
                      <ArrowRight size={16} strokeWidth={1.5} />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Cost Comparison vs Churnkey */}
      <section id="compare" className="mx-auto max-w-[1160px] px-6 py-20 sm:px-8 sm:py-24">
        <SavingsCalculator />

        <div className="mt-8 overflow-hidden rounded-[16px] border border-stone-hairline bg-stone-card shadow-surface-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[14px]">
              <thead>
                <tr className="border-b border-stone-hairline bg-stone-page text-[12px] text-stone-muted">
                  <th className="px-6 py-3.5 font-medium">Capability</th>
                  <th className="px-6 py-3.5 font-medium">Churnkey</th>
                  <th className="px-6 py-3.5 font-medium text-stone-ink">
                    Potstickers self-hosted
                  </th>
                  <th className="px-6 py-3.5 font-medium text-terracotta">
                    Potstickers Cloud Pro
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-hairline">
                <tr>
                  <td className="px-6 py-4 font-medium text-stone-ink">Monthly price</td>
                  <td className="px-6 py-4 font-mono text-[13px] text-stone-secondary tabular-nums">
                    $250 – $850+/mo
                  </td>
                  <td className="px-6 py-4 font-mono text-[13px] font-medium text-positive tabular-nums">
                    $0 forever
                  </td>
                  <td className="px-6 py-4 font-mono text-[13px] font-medium text-stone-ink tabular-nums">
                    $29/mo flat
                  </td>
                </tr>
                <tr>
                  <td className="px-6 py-4 font-medium text-stone-ink">Revenue-share tax</td>
                  <td className="px-6 py-4 text-stone-secondary">Scales with MRR</td>
                  <td className="px-6 py-4 font-mono text-[13px] text-positive tabular-nums">0%</td>
                  <td className="px-6 py-4 font-mono text-[13px] text-positive tabular-nums">0%</td>
                </tr>
                <tr>
                  <td className="px-6 py-4 font-medium text-stone-ink">
                    Drop-in Stripe cancel modal and coupons
                  </td>
                  <td className="px-6 py-4 text-stone-secondary">Included</td>
                  <td className="px-6 py-4 text-stone-ink">Included (/embed.js)</td>
                  <td className="px-6 py-4 text-stone-ink">Included (Global CDN)</td>
                </tr>
                <tr>
                  <td className="px-6 py-4 font-medium text-stone-ink">
                    HMAC-verified idempotent dunning
                  </td>
                  <td className="px-6 py-4 text-stone-secondary">Included</td>
                  <td className="px-6 py-4 text-stone-ink">Included (Resend / SMTP)</td>
                  <td className="px-6 py-4 text-stone-ink">Included + managed mail</td>
                </tr>
                <tr>
                  <td className="px-6 py-4 font-medium text-stone-ink">
                    Source code and data ownership
                  </td>
                  <td className="px-6 py-4 text-stone-secondary">Proprietary SaaS</td>
                  <td className="px-6 py-4 text-stone-ink">AGPL-3.0 · Your database</td>
                  <td className="px-6 py-4 text-stone-ink">Open core · Export anytime</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Architecture / 3 Core Loops */}
      <section
        id="architecture"
        className="border-y border-stone-hairline bg-stone-raised/45 py-20 sm:py-24"
      >
        <div className="mx-auto max-w-[1160px] px-6 sm:px-8">
          <div className="max-w-xl">
            <div className="text-[12px] leading-4 tracking-[0.01em] text-stone-muted">
              How it works
            </div>
            <h2 className="mt-2 font-sans text-[28px] sm:text-[34px] font-medium leading-[1.15] tracking-[-0.02em] text-stone-ink">
              Three retention loops, no black boxes
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="flex flex-col justify-between rounded-[16px] border border-stone-hairline bg-stone-card p-6 shadow-surface-sm">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[12px] text-stone-muted">01 · Cancel flow</span>
                  <Layers size={16} strokeWidth={1.5} className="text-stone-muted" />
                </div>
                <h3 className="mt-3 font-sans text-[18px] font-medium leading-6 text-stone-ink">
                  One-line drop-in modal
                </h3>
                <p className="mt-2 text-[14px] leading-[22px] text-stone-secondary">
                  Load{" "}
                  <code className="rounded-[4px] bg-stone-raised px-1.5 py-0.5 font-mono text-[12px] text-stone-ink">
                    /embed.js
                  </code>{" "}
                  on your billing page. Capture structured exit reasons before a subscriber cancels
                  in Stripe.
                </p>
              </div>
              <pre className="mt-5 overflow-x-auto rounded-[8px] bg-stone-ink p-4 font-mono text-[12px] leading-[18px] text-stone-page">
{`Potstickers.openCancelFlow({
  apiKey: "${project.public_key}",
  subscriptionId: sub.id,
  mrrCents: 19900,
});`}
              </pre>
            </div>

            <div className="flex flex-col justify-between rounded-[16px] border border-stone-hairline bg-stone-card p-6 shadow-surface-sm">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[12px] text-stone-muted">02 · Offer rules</span>
                  <SlidersHorizontal size={16} strokeWidth={1.5} className="text-stone-muted" />
                </div>
                <h3 className="mt-3 font-sans text-[18px] font-medium leading-6 text-stone-ink">
                  Real Stripe coupons and pauses
                </h3>
                <p className="mt-2 text-[14px] leading-[22px] text-stone-secondary">
                  Map each exit reason to a repeating Stripe coupon, billing pause, plan downgrade,
                  or founder credit.
                </p>
              </div>
              <div className="mt-5 rounded-[8px] border border-stone-hairline bg-stone-page p-4 text-[13px]">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-stone-secondary">Too expensive</span>
                    <span className="font-mono text-[12px] text-terracotta tabular-nums">
                      30% off · 3 mo
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-stone-secondary">Temporary break</span>
                    <span className="font-mono text-[12px] text-stone-ink tabular-nums">
                      Pause · 1 mo
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-stone-secondary">Other reason</span>
                    <span className="font-mono text-[12px] text-stone-ink tabular-nums">
                      Starter $19/mo
                    </span>
                  </div>
                </div>
                <div className="mt-3.5 receipt-rule pt-3 flex items-center justify-between font-mono text-[12px] text-stone-muted">
                  <span>MRR math</span>
                  <span className="text-stone-ink">Strictly bounded</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-[16px] border border-stone-hairline bg-stone-card p-6 shadow-surface-sm">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[12px] text-stone-muted">03 · Dunning</span>
                  <MailCheck size={16} strokeWidth={1.5} className="text-stone-muted" />
                </div>
                <h3 className="mt-3 font-sans text-[18px] font-medium leading-6 text-stone-ink">
                  Idempotent payment recovery
                </h3>
                <p className="mt-2 text-[14px] leading-[22px] text-stone-secondary">
                  Verifies{" "}
                  <code className="rounded-[4px] bg-stone-raised px-1.5 py-0.5 font-mono text-[12px] text-stone-ink">
                    stripe-signature
                  </code>{" "}
                  HMACs, deduplicates webhook replays by event ID, and runs Day 0, Day 3, and Day 7
                  recovery mail.
                </p>
              </div>
              <div className="mt-5 space-y-2.5 rounded-[8px] border border-stone-hairline bg-stone-page p-4 font-mono text-[12px] text-stone-secondary">
                <div className="flex justify-between gap-2">
                  <span>invoice.payment_failed</span>
                  <span className="text-terracotta">Day 0 mail</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>replay same evt_id</span>
                  <span className="text-stone-muted">0 duplicates</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>invoice.paid</span>
                  <span className="text-positive">MRR recovered</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Open-Core Pricing Section */}
      <section id="pricing" className="mx-auto max-w-[1160px] px-6 py-20 sm:px-8 sm:py-24">
        <div className="max-w-xl">
          <div className="text-[12px] leading-4 tracking-[0.01em] text-stone-muted">
            Open-core pricing
          </div>
          <h2 className="mt-2 font-sans text-[28px] sm:text-[34px] font-medium leading-[1.15] tracking-[-0.02em] text-stone-ink">
            Free to self-host, flat pricing in the cloud
          </h2>
          <p className="mt-3 text-[15px] leading-6 text-stone-secondary">
            No sales calls required for core retention features, and no percentage cut of the
            revenue you save
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          {/* Tier 1: Self-Hosted */}
          <div className="flex flex-col justify-between rounded-[16px] border border-stone-hairline bg-stone-card p-6 shadow-surface-sm">
            <div>
              <div className="text-[12px] text-stone-muted">Community · AGPL-3.0</div>
              <h3 className="mt-2 font-sans text-[20px] font-medium text-stone-ink">
                Self-hosted
              </h3>
              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="font-mono text-[32px] font-medium leading-none text-stone-ink tabular-nums">
                  $0
                </span>
                <span className="text-[13px] text-stone-muted">/ forever</span>
              </div>
              <p className="mt-3 text-[14px] leading-[22px] text-stone-secondary">
                Deploy on your own VPS, Fly.io, Railway, or Docker host in under a minute
              </p>
              <ul className="mt-6 space-y-3 border-t border-stone-hairline pt-5 text-[14px] text-stone-secondary">
                {[
                  "Unlimited cancel sessions and offers",
                  "Real Stripe coupons, pauses, and downgrades",
                  "HMAC-verified dunning via Resend or SMTP",
                  "Zero-config SQLite and PostgreSQL schema",
                  "Full source code under AGPL-3.0",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check
                      size={16}
                      strokeWidth={1.5}
                      className="mt-0.5 shrink-0 text-stone-muted"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <Link
              href="/dashboard"
              className="mt-8 inline-flex h-10 w-full items-center justify-center rounded-[8px] border border-stone-hairline-strong bg-stone-page text-[14px] font-medium text-stone-ink transition-[background-color,transform] duration-150 ease-unslop hover:bg-stone-raised active:scale-[0.98]"
            >
              Launch local dashboard
            </Link>
          </div>

          {/* Tier 2: Cloud Pro */}
          <div className="flex flex-col justify-between rounded-[16px] border border-terracotta/40 bg-stone-card p-6 shadow-surface-float">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-terracotta">Managed cloud</span>
                <span className="font-mono text-[12px] text-stone-muted">Recommended</span>
              </div>
              <h3 className="mt-2 font-sans text-[20px] font-medium text-stone-ink">Cloud Pro</h3>
              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="font-mono text-[32px] font-medium leading-none text-stone-ink tabular-nums">
                  $29
                </span>
                <span className="text-[13px] text-stone-muted">/ month flat</span>
              </div>
              <p className="mt-3 text-[14px] leading-[22px] text-stone-secondary">
                Managed Postgres, edge CDN delivery, and high-deliverability dunning mail with zero
                revenue tax
              </p>
              <ul className="mt-6 space-y-3 receipt-rule pt-5 text-[14px] text-stone-secondary">
                {[
                  "Everything in Self-hosted",
                  "Managed edge CDN for /embed.js",
                  "Managed Resend dunning deliverability",
                  "Custom domain and white-label widget",
                  "Daily backups and Slack recovery alerts",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check
                      size={16}
                      strokeWidth={1.5}
                      className="mt-0.5 shrink-0 text-terracotta"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <Link
              href="/dashboard?tab=install"
              className="mt-8 inline-flex h-10 w-full items-center justify-center rounded-[8px] bg-terracotta text-[14px] font-medium text-white transition-[background-color,transform] duration-150 ease-unslop hover:bg-terracotta-hover active:scale-[0.98]"
            >
              Start Cloud Pro trial
            </Link>
          </div>

          {/* Tier 3: Enterprise */}
          <div className="flex flex-col justify-between rounded-[16px] border border-stone-hairline bg-stone-page p-6">
            <div>
              <div className="text-[12px] text-stone-muted">Enterprise (ee/)</div>
              <h3 className="mt-2 font-sans text-[20px] font-medium text-stone-ink">Enterprise</h3>
              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="font-mono text-[32px] font-medium leading-none text-stone-ink tabular-nums">
                  $199
                </span>
                <span className="text-[13px] text-stone-muted">/ month</span>
              </div>
              <p className="mt-3 text-[14px] leading-[22px] text-stone-secondary">
                Commercial license for teams operating multiple Stripe accounts or strict compliance
              </p>
              <ul className="mt-6 space-y-3 border-t border-stone-hairline pt-5 text-[14px] text-stone-secondary">
                {[
                  "SAML 2.0 and OIDC SSO (ee/sso.ts)",
                  "Multi-workspace RBAC (ee/workspaces.ts)",
                  "A/B offer experiments (ee/experiments.ts)",
                  "Commercial license exemption",
                  "Dedicated onboarding and SLA",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check
                      size={16}
                      strokeWidth={1.5}
                      className="mt-0.5 shrink-0 text-stone-muted"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <Link
              href="/dashboard"
              className="mt-8 inline-flex h-10 w-full items-center justify-center rounded-[8px] border border-stone-hairline-strong bg-stone-card text-[14px] font-medium text-stone-ink transition-[background-color,transform] duration-150 ease-unslop hover:bg-stone-raised active:scale-[0.98]"
            >
              Inspect EE architecture
            </Link>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-stone-hairline py-10">
        <div className="mx-auto flex max-w-[1160px] flex-col items-center justify-between gap-4 px-6 text-[13px] text-stone-muted sm:flex-row sm:px-8">
          <div className="flex items-center gap-3">
            <PotstickersLogo size={20} />
            <span aria-hidden="true">·</span>
            <span>Open-source Stripe retention under AGPL-3.0</span>
          </div>
          <div className="flex items-center gap-6">
            <Link
              href="/dashboard"
              className="transition-colors duration-150 ease-unslop hover:text-stone-ink"
            >
              Dashboard
            </Link>
            <Link
              href="/widget"
              className="transition-colors duration-150 ease-unslop hover:text-stone-ink"
            >
              Widget
            </Link>
            <a
              href="/embed.js"
              className="transition-colors duration-150 ease-unslop hover:text-stone-ink"
            >
              embed.js
            </a>
            <a
              href="https://github.com/jh1nresh/potstickers"
              target="_blank"
              rel="noreferrer"
              className="transition-colors duration-150 ease-unslop hover:text-stone-ink"
            >
              GitHub
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
