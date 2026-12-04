import Link from "next/link";
import { ArrowRight, Check, Layers, MailCheck, SlidersHorizontal } from "lucide-react";
import { CancelFlowWidget } from "@/components/CancelFlowWidget";
import { PotstickersLogo } from "@/components/Logo";
import { SavingsCalculator } from "@/components/SavingsCalculator";
import { getDashboardMetrics, getDefaultProject } from "@/lib/db";
import { formatCurrencyCents } from "@/lib/retention";

export const dynamic = "force-dynamic";

const COMPARE_ROWS: Array<[string, string, string, string, boolean?]> = [
  ["Monthly price", "$250 – $850+/mo", "$0 forever", "$29/mo flat", true],
  ["Revenue-share tax", "Scales with MRR", "0%", "0%", true],
  ["Drop-in Stripe cancel modal and coupons", "Included", "Included (/embed.js)", "Included (Global CDN)"],
  ["HMAC-verified idempotent dunning", "Included", "Included (Resend / SMTP)", "Included + managed mail"],
  ["Source code and data ownership", "Proprietary SaaS", "AGPL-3.0 · Your database", "Open core · Export anytime"],
];

const PRICING_TIERS = [
  {
    badge: "Community · AGPL-3.0",
    name: "Self-hosted",
    price: "$0",
    unit: "/ forever",
    desc: "Deploy on your own VPS, Fly.io, Railway, or Docker host in under a minute",
    features: ["Unlimited cancel sessions and offers", "Real Stripe coupons, pauses, and downgrades", "HMAC-verified dunning via Resend or SMTP", "Zero-config SQLite and PostgreSQL schema", "Full source code under AGPL-3.0"],
    cta: "Launch local dashboard",
    href: "/dashboard",
    cardCls: "border-stone-hairline bg-stone-card shadow-surface-sm",
    listCls: "border-t border-stone-hairline",
    btnCls: "border border-stone-hairline-strong bg-stone-page text-stone-ink hover:bg-stone-raised",
    featured: false,
  },
  {
    badge: "Managed cloud",
    tag: "Recommended",
    name: "Cloud Pro",
    price: "$29",
    unit: "/ month flat",
    desc: "Managed Postgres, edge CDN delivery, and high-deliverability dunning mail with zero revenue tax",
    features: ["Everything in Self-hosted", "Managed edge CDN for /embed.js", "Managed Resend dunning deliverability", "Custom domain and white-label widget", "Daily backups and Slack recovery alerts"],
    cta: "Start Cloud Pro trial",
    href: "/dashboard?tab=install",
    cardCls: "border-terracotta/40 bg-stone-card shadow-surface-float",
    listCls: "receipt-rule",
    btnCls: "bg-terracotta text-white hover:bg-terracotta-hover",
    featured: true,
  },
  {
    badge: "Enterprise (ee/)",
    name: "Enterprise",
    price: "$199",
    unit: "/ month",
    desc: "Commercial license for teams operating multiple Stripe accounts or strict compliance",
    features: ["SAML 2.0 and OIDC SSO (ee/sso.ts)", "Multi-workspace RBAC (ee/workspaces.ts)", "A/B offer experiments (ee/experiments.ts)", "Commercial license exemption", "Dedicated onboarding and SLA"],
    cta: "Inspect EE architecture",
    href: "/dashboard",
    cardCls: "border-stone-hairline bg-stone-page",
    listCls: "border-t border-stone-hairline",
    btnCls: "border border-stone-hairline-strong bg-stone-card text-stone-ink hover:bg-stone-raised",
    featured: false,
  },
];

const CONFIGURED_OFFERS: Array<[string, string]> = [
  ["Too expensive", "30% off · 3 mo"],
  ["Temporary break", "Pause · 1 mo"],
  ["Other reason", "Starter Lite · $19/mo"],
];

const RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/35";

export default function HomePage() {
  const project = getDefaultProject();
  const metrics = getDashboardMetrics(project.id);
  const ledgerRows = [
    { label: "Saved MRR", value: formatCurrencyCents(metrics.savedMrrCents), accent: true },
    { label: "Cancel save rate", value: `${metrics.saveRatePercent}%`, accent: false },
    { label: "Dunning recovered", value: formatCurrencyCents(metrics.recoveredDunningCents), accent: false },
  ];

  return (
    <div className="min-h-[100dvh] bg-stone-page text-stone-ink">
      <header className="sticky top-0 z-30 border-b border-stone-hairline bg-stone-page/90 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1160px] items-center justify-between px-6 sm:px-8">
          <div className="flex items-center gap-10">
            <Link href="/" className={`rounded-[6px] ${RING}`}><PotstickersLogo /></Link>
            <nav aria-label="Primary" className="hidden items-center gap-7 text-[14px] text-stone-secondary md:flex">
              <a href="#compare" className="transition-colors duration-150 ease-unslop hover:text-stone-ink">Compare</a>
              <a href="#architecture" className="transition-colors duration-150 ease-unslop hover:text-stone-ink">How it works</a>
              <a href="#pricing" className="transition-colors duration-150 ease-unslop hover:text-stone-ink">Pricing</a>
              <Link href="/widget" className="transition-colors duration-150 ease-unslop hover:text-stone-ink">Widget</Link>
            </nav>
          </div>
          <div className="flex items-center gap-5">
            <a href="https://github.com/jh1nresh/potstickers" target="_blank" rel="noreferrer" className="hidden text-[14px] text-stone-secondary transition-colors duration-150 ease-unslop hover:text-stone-ink sm:inline-block">
              GitHub
            </a>
            <Link href="/dashboard" className={`inline-flex h-[34px] items-center rounded-[8px] bg-stone-ink px-4 text-[13px] font-medium text-stone-card transition-[background-color,transform] duration-150 ease-unslop hover:bg-stone-ink/90 active:scale-[0.98] ${RING}`}>
              Dashboard
            </Link>
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden border-b border-stone-hairline">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[500px] select-none sm:h-[540px]">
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
              <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, #F7F4EE 0%, rgba(247,244,238,0.92) 20%, rgba(247,244,238,0) 45%)" }} />
              <div className="absolute inset-0" style={{ background: "linear-gradient(270deg, #F7F4EE 0%, rgba(247,244,238,0) 11%)" }} />
              <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, #F7F4EE 0%, rgba(247,244,238,0) 16%, rgba(247,244,238,0) 82%, #F7F4EE 100%)" }} />
            </div>
          </div>
        </div>

        <div className="relative mx-auto max-w-[1160px] px-6 sm:px-8">
          <div className="max-w-[640px] pt-16 pb-12 sm:pt-20 lg:pt-[88px] lg:pb-14">
            <h1 className="animate-rise font-serif text-[40px] font-normal leading-[1.04] tracking-[-0.025em] text-stone-ink sm:text-[52px] lg:text-[58px]">
              Stop paying $250/mo to keep your own customers
            </h1>
            <p className="animate-rise-delay-1 mt-5 max-w-[34rem] text-[18px] font-normal leading-[28px] text-stone-secondary">
              Drop-in Stripe cancel flows, rule-based retention offers, and idempotent failed-payment recovery — self-hosted free or $29/mo flat
            </p>
            <div className="animate-rise-delay-2 mt-8 flex flex-wrap items-center gap-3">
              <Link href="/dashboard" className={`inline-flex h-11 items-center rounded-[8px] bg-terracotta px-5 text-[14px] font-medium text-white shadow-surface-sm transition-[background-color,transform] duration-150 ease-unslop hover:bg-terracotta-hover active:scale-[0.98] ${RING}`}>
                Open dashboard
              </Link>
              <Link href="/widget" className={`inline-flex h-11 items-center rounded-[8px] border border-stone-hairline-strong bg-stone-card/90 px-5 text-[14px] font-medium text-stone-ink transition-[background-color,transform] duration-150 ease-unslop hover:bg-stone-card active:scale-[0.98] ${RING}`}>
                Launch fullscreen widget
              </Link>
            </div>
          </div>

          <div className="animate-rise-delay-3 pb-20 sm:pb-24">
            <div className="overflow-hidden rounded-[16px] border border-stone-hairline bg-stone-card shadow-surface-float">
              <div className="flex h-11 items-center justify-between gap-2 border-b border-stone-hairline bg-stone-page px-5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex shrink-0 items-center gap-1.5" aria-hidden="true">
                    <span className="h-2 w-2 rounded-full bg-stone-ink/15" />
                    <span className="h-2 w-2 rounded-full bg-stone-ink/15" />
                    <span className="h-2 w-2 rounded-full bg-stone-ink/15" />
                  </span>
                  <span className="truncate text-[13px] font-medium text-stone-secondary">Acme Cloud · Cancel subscription</span>
                </div>
                <span className="shrink-0 font-mono text-[12px] text-stone-muted">Live preview · SQLite</span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12">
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

                <div className="flex flex-col justify-between bg-stone-page/60 p-6 lg:col-span-5">
                  <div>
                    <div className="text-[12px] leading-4 tracking-[0.01em] text-stone-muted">Live instance ledger</div>
                    <p className="mt-1.5 text-[13px] leading-5 text-stone-secondary">Accepting an offer updates SQLite immediately</p>

                    <div className="mt-5 space-y-3">
                      {ledgerRows.map((row, idx) => (
                        <div key={row.label} className={`flex items-baseline justify-between gap-3 ${idx < ledgerRows.length - 1 ? "border-b border-stone-hairline pb-3" : ""}`}>
                          <span className="text-[13px] text-stone-secondary">{row.label}</span>
                          <span className={`font-mono text-[22px] font-medium leading-none tabular-nums ${row.accent ? "text-terracotta" : "text-stone-ink"}`}>
                            {row.value}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="mt-6 receipt-rule pt-5">
                      <div className="text-[12px] leading-4 tracking-[0.01em] text-stone-muted">Configured save offers</div>
                      <div className="mt-3 space-y-2.5 text-[13px]">
                        {CONFIGURED_OFFERS.map(([reason, summary]) => (
                          <div key={reason} className="flex items-center justify-between gap-2">
                            <span className="text-stone-secondary">{reason}</span>
                            <span className="shrink-0 font-mono text-[12px] text-stone-ink tabular-nums">{summary}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 border-t border-stone-hairline pt-4">
                    <Link href="/dashboard" className={`inline-flex items-center gap-2 rounded-[4px] text-[13px] font-medium text-stone-ink transition-colors duration-150 ease-unslop hover:text-terracotta ${RING}`}>
                      <span>Inspect full dashboard</span>
                      <ArrowRight size={16} strokeWidth={1.5} className="shrink-0" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="compare" className="mx-auto max-w-[1160px] px-6 py-20 sm:px-8 sm:py-24">
        <SavingsCalculator />
        <div className="mt-8 overflow-hidden rounded-[16px] border border-stone-hairline bg-stone-card shadow-surface-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[14px]">
              <thead>
                <tr className="border-b border-stone-hairline bg-stone-page text-[12px] text-stone-muted">
                  <th className="px-6 py-3.5 font-medium">Capability</th>
                  <th className="px-6 py-3.5 font-medium">Churnkey</th>
                  <th className="px-6 py-3.5 font-medium text-stone-ink">Potstickers self-hosted</th>
                  <th className="px-6 py-3.5 font-medium text-terracotta">Potstickers Cloud Pro</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-hairline">
                {COMPARE_ROWS.map(([cap, ck, selfHost, cloud, mono]) => (
                  <tr key={cap}>
                    <td className="px-6 py-4 font-medium text-stone-ink">{cap}</td>
                    <td className={`px-6 py-4 text-stone-secondary ${mono ? "font-mono text-[13px] tabular-nums" : ""}`}>{ck}</td>
                    <td className={`px-6 py-4 ${mono ? "font-mono text-[13px] font-medium text-positive tabular-nums" : "text-stone-ink"}`}>{selfHost}</td>
                    <td className={`px-6 py-4 ${mono ? `font-mono text-[13px] font-medium tabular-nums ${cloud === "0%" ? "text-positive" : "text-stone-ink"}` : "text-stone-ink"}`}>{cloud}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section id="architecture" className="border-y border-stone-hairline bg-stone-raised/45 py-20 sm:py-24">
        <div className="mx-auto max-w-[1160px] px-6 sm:px-8">
          <div className="max-w-xl">
            <div className="text-[12px] leading-4 tracking-[0.01em] text-stone-muted">How it works</div>
            <h2 className="mt-2 font-sans text-[28px] sm:text-[34px] font-medium leading-[1.15] tracking-[-0.02em] text-stone-ink">
              Three retention loops, no black boxes
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="flex flex-col justify-between rounded-[16px] border border-stone-hairline bg-stone-card p-6 shadow-surface-sm">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[12px] text-stone-muted">01 · Cancel flow</span>
                  <Layers size={16} strokeWidth={1.5} className="shrink-0 text-stone-muted" />
                </div>
                <h3 className="mt-3 font-sans text-[18px] font-medium leading-6 text-stone-ink">One-line drop-in modal</h3>
                <p className="mt-2 text-[14px] leading-[22px] text-stone-secondary">
                  Load <code className="rounded-[4px] bg-stone-raised px-1.5 py-0.5 font-mono text-[12px] text-stone-ink">/embed.js</code> on your billing page. Capture structured exit reasons before a subscriber cancels in Stripe.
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
                  <SlidersHorizontal size={16} strokeWidth={1.5} className="shrink-0 text-stone-muted" />
                </div>
                <h3 className="mt-3 font-sans text-[18px] font-medium leading-6 text-stone-ink">Real Stripe coupons and pauses</h3>
                <p className="mt-2 text-[14px] leading-[22px] text-stone-secondary">
                  Map each exit reason to a repeating Stripe coupon, billing pause, plan downgrade, or founder credit.
                </p>
              </div>
              <div className="mt-5 rounded-[8px] border border-stone-hairline bg-stone-page p-4 text-[13px]">
                <div className="space-y-2.5">
                  {CONFIGURED_OFFERS.map(([reason, summary], idx) => (
                    <div key={reason} className="flex items-center justify-between gap-2">
                      <span className="text-stone-secondary">{reason}</span>
                      <span className={`font-mono text-[12px] tabular-nums ${idx === 0 ? "text-terracotta" : "text-stone-ink"}`}>{summary}</span>
                    </div>
                  ))}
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
                  <MailCheck size={16} strokeWidth={1.5} className="shrink-0 text-stone-muted" />
                </div>
                <h3 className="mt-3 font-sans text-[18px] font-medium leading-6 text-stone-ink">Idempotent payment recovery</h3>
                <p className="mt-2 text-[14px] leading-[22px] text-stone-secondary">
                  Verifies <code className="rounded-[4px] bg-stone-raised px-1.5 py-0.5 font-mono text-[12px] text-stone-ink">stripe-signature</code> HMACs, deduplicates webhook replays by event ID, and runs Day 0, Day 3, and Day 7 recovery mail.
                </p>
              </div>
              <div className="mt-5 space-y-2.5 rounded-[8px] border border-stone-hairline bg-stone-page p-4 font-mono text-[12px] text-stone-secondary">
                <div className="flex justify-between gap-2"><span>invoice.payment_failed</span><span className="text-terracotta">Day 0 mail</span></div>
                <div className="flex justify-between gap-2"><span>replay same evt_id</span><span className="text-stone-muted">0 duplicates</span></div>
                <div className="flex justify-between gap-2"><span>invoice.paid</span><span className="text-positive">MRR recovered</span></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="pricing" className="mx-auto max-w-[1160px] px-6 py-20 sm:px-8 sm:py-24">
        <div className="max-w-xl">
          <div className="text-[12px] leading-4 tracking-[0.01em] text-stone-muted">Open-core pricing</div>
          <h2 className="mt-2 font-sans text-[28px] sm:text-[34px] font-medium leading-[1.15] tracking-[-0.02em] text-stone-ink">
            Free to self-host, flat pricing in the cloud
          </h2>
          <p className="mt-3 text-[15px] leading-6 text-stone-secondary">
            No sales calls required for core retention features, and no percentage cut of the revenue you save
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          {PRICING_TIERS.map((tier) => (
            <div key={tier.name} className={`flex flex-col justify-between rounded-[16px] border p-6 ${tier.cardCls}`}>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[12px] ${tier.featured ? "font-medium text-terracotta" : "text-stone-muted"}`}>{tier.badge}</span>
                  {tier.tag && <span className="font-mono text-[12px] text-stone-muted">{tier.tag}</span>}
                </div>
                <h3 className="mt-2 font-sans text-[20px] font-medium text-stone-ink">{tier.name}</h3>
                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="font-mono text-[32px] font-medium leading-none text-stone-ink tabular-nums">{tier.price}</span>
                  <span className="text-[13px] text-stone-muted">{tier.unit}</span>
                </div>
                <p className="mt-3 text-[14px] leading-[22px] text-stone-secondary">{tier.desc}</p>
                <ul className={`mt-6 space-y-3 pt-5 text-[14px] text-stone-secondary ${tier.listCls}`}>
                  {tier.features.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check size={16} strokeWidth={1.5} className={`mt-0.5 shrink-0 ${tier.featured ? "text-terracotta" : "text-stone-muted"}`} />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Link href={tier.href} className={`mt-8 inline-flex h-10 w-full items-center justify-center rounded-[8px] text-[14px] font-medium transition-[background-color,transform] duration-150 ease-unslop active:scale-[0.98] ${RING} ${tier.btnCls}`}>
                {tier.cta}
              </Link>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-stone-hairline py-10 pb-[calc(2.5rem+env(safe-area-inset-bottom,0px))]">
        <div className="mx-auto flex max-w-[1160px] flex-col items-center justify-between gap-4 px-6 text-[13px] text-stone-muted sm:flex-row sm:px-8">
          <div className="flex items-center gap-3">
            <PotstickersLogo size={20} />
            <span aria-hidden="true">·</span>
            <span>Open-source Stripe retention under AGPL-3.0</span>
          </div>
          <div className="flex items-center gap-6">
            <Link href="/dashboard" className="transition-colors duration-150 ease-unslop hover:text-stone-ink">Dashboard</Link>
            <Link href="/widget" className="transition-colors duration-150 ease-unslop hover:text-stone-ink">Widget</Link>
            <a href="/embed.js" className="transition-colors duration-150 ease-unslop hover:text-stone-ink">embed.js</a>
            <a href="https://github.com/jh1nresh/potstickers" target="_blank" rel="noreferrer" className="transition-colors duration-150 ease-unslop hover:text-stone-ink">GitHub</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
