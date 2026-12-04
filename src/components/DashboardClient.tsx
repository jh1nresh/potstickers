"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Code2,
  Copy,
  Home,
  LayoutDashboard,
  MailCheck,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import { PotstickersLogo } from "@/components/Logo";
import { RetentionMrrChart } from "@/components/RetentionMrrChart";
import { formatCurrencyCents, getExitReasonLabel } from "@/lib/retention";
import type {
  CancelSession,
  DashboardMetrics,
  DunningCase,
  DunningRule,
  EmailOutboxItem,
  OfferRule,
  OfferType,
  WebhookEventRecord,
} from "@/lib/types";

interface DashboardPayload {
  project: {
    id: string;
    name: string;
    apiKeyPrefix: string;
    publicKey: string;
    webhookSecretPrefix: string;
    brandColor: string;
    createdAt: string;
  };
  metrics: DashboardMetrics;
  offerRules: OfferRule[];
  sessions: CancelSession[];
  dunningRules: DunningRule[];
  dunningCases: DunningCase[];
  webhookEvents: WebhookEventRecord[];
  emailOutbox: EmailOutboxItem[];
  runtime: {
    stripeMode: "live" | "simulated";
    mailProvider: "resend" | "smtp" | "local_outbox";
    database: { dialect: string; configuredPathOrUrl: string; postgresReady: boolean };
    enterprise: { licensed: boolean; edition: string; licenseHint: string };
  };
}

type DashboardTab = "overview" | "rules" | "dunning" | "install";

const CARD = "rounded-[12px] border border-app-hairline bg-app-card shadow-app-card";
const RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/35";
const INPUT = "mt-1.5 h-9 w-full rounded-[8px] border border-app-hairline-strong bg-app-page px-3 text-[13px] text-app-ink focus:border-terracotta/60 focus:bg-app-card focus:outline-none";
const TEXTAREA = "mt-1.5 w-full rounded-[8px] border border-app-hairline-strong bg-app-page px-3 py-2 text-[13px] leading-5 text-app-ink focus:border-terracotta/60 focus:bg-app-card focus:outline-none";
const BTN_DARK = `inline-flex h-9 items-center justify-center rounded-[8px] bg-app-ink px-4 text-[13px] font-medium text-white transition-[background-color,transform] duration-150 ease-unslop hover:bg-app-ink/90 active:scale-[0.98] disabled:opacity-60 ${RING}`;
const BTN_SEC = `inline-flex h-9 items-center justify-center rounded-[8px] border border-app-hairline-strong bg-app-card px-4 text-[13px] font-medium text-app-ink transition-[background-color,transform] duration-150 ease-unslop hover:bg-app-raised active:scale-[0.98] disabled:opacity-45 ${RING}`;
const BTN_TERRA = `inline-flex h-9 items-center justify-center rounded-[8px] bg-terracotta px-4 text-[13px] font-medium text-white transition-[background-color,transform] duration-150 ease-unslop hover:bg-terracotta-hover active:scale-[0.98] disabled:opacity-60 ${RING}`;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function outcomeMeta(outcome: CancelSession["outcome"]) {
  const map = {
    saved_discount: { label: "Saved · Discount", dot: "bg-positive", text: "text-app-ink" },
    saved_pause: { label: "Saved · Pause", dot: "bg-positive", text: "text-app-ink" },
    saved_downgrade: { label: "Saved · Downgrade", dot: "bg-terracotta", text: "text-app-ink" },
    saved_feedback: { label: "Saved · Feedback", dot: "bg-positive", text: "text-app-ink" },
    canceled: { label: "Canceled", dot: "bg-neutral-400", text: "text-app-secondary" },
    started: { label: "Started", dot: "bg-neutral-300", text: "text-app-muted" },
  };
  return map[outcome] ?? map.started;
}

function dunningStatusMeta(status: DunningCase["status"]) {
  if (status === "recovered") return { label: "Recovered", dot: "bg-positive", text: "text-positive" };
  if (status === "open") return { label: "Open", dot: "bg-terracotta", text: "text-terracotta" };
  return { label: "Canceled", dot: "bg-neutral-400", text: "text-app-muted" };
}

function offerSummaryText(r: OfferRule): string {
  if (r.offer_type === "discount") return `${r.discount_percent}% off · ${r.duration_months} mo`;
  if (r.offer_type === "pause") return `Pause · ${r.pause_months} mo`;
  if (r.offer_type === "downgrade") return `${r.downgrade_plan_name || "Starter"} · ${formatCurrencyCents(r.downgrade_price_cents)}/mo`;
  return r.discount_percent > 0 ? `Founder credit · ${r.discount_percent}% off` : "Founder follow-up";
}

function CopyButton({ copied, onClick }: { copied: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`inline-flex h-8 min-w-[78px] shrink-0 items-center justify-center gap-1.5 rounded-[8px] border border-app-hairline-strong bg-app-card px-3 text-[12px] font-medium text-app-ink transition-[background-color,transform] duration-150 ease-unslop hover:bg-app-raised active:scale-[0.98] ${RING}`}>
      {copied ? <><Check size={14} strokeWidth={1.5} className="shrink-0 text-positive" /><span>Copied</span></> : <><Copy size={14} strokeWidth={1.5} className="shrink-0 text-app-muted" /><span>Copy</span></>}
    </button>
  );
}

export function DashboardClient({ initialTab = "overview" }: { initialTab?: DashboardTab }) {
  const [tab, setTab] = useState<DashboardTab>(initialTab);
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [adminTokenInput, setAdminTokenInput] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [ruleDrafts, setRuleDrafts] = useState<Record<string, OfferRule>>({});
  const [savingRuleId, setSavingRuleId] = useState<string | null>(null);
  const [dunningDrafts, setDunningDrafts] = useState<Record<number, DunningRule>>({});
  const [savingStep, setSavingStep] = useState<number | null>(null);
  const [simEmail, setSimEmail] = useState("billing@launchpad-saas.io");
  const [simInvoiceId, setSimInvoiceId] = useState("in_sim_demo_401");
  const [simAmountDollars, setSimAmountDollars] = useState("149");
  const [lastSimEventId, setLastSimEventId] = useState<string | null>(null);
  const [simOutput, setSimOutput] = useState<string | null>(null);
  const [simBusy, setSimBusy] = useState(false);
  const [rotatedSecret, setRotatedSecret] = useState<string | null>(null);
  const [rotatingKeys, setRotatingKeys] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3500);
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      let res = await fetch("/api/dashboard", { cache: "no-store" });
      if (res.status === 401) {
        const boot = await fetch("/api/auth/session", { method: "POST" });
        if (boot.ok) res = await fetch("/api/dashboard", { cache: "no-store" });
        else { setAuthNeeded(true); setLoading(false); return; }
      }
      if (!res.ok) throw new Error("Failed to load dashboard");
      const json = (await res.json()) as DashboardPayload;
      setData(json);
      setAuthNeeded(false);
      setRuleDrafts(Object.fromEntries(json.offerRules.map((r) => [r.reason_code, r])));
      setDunningDrafts(Object.fromEntries(json.dunningRules.map((dr) => [dr.step_number, dr])));
    } catch {
      showToast("Could not refresh dashboard data");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { void loadDashboard(); }, [loadDashboard]);

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const res = await fetch("/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: adminTokenInput }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: "Invalid token" }));
      setAuthError(err.error || "Invalid admin token");
      return;
    }
    setAdminTokenInput("");
    await loadDashboard();
  }

  async function handleSaveOfferRule(reasonCode: string) {
    const draft = ruleDrafts[reasonCode];
    if (!draft) return;
    setSavingRuleId(reasonCode);
    try {
      const res = await fetch("/api/rules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...draft,
          discount_percent: Number(draft.discount_percent) || 0,
          duration_months: Number(draft.duration_months) || 1,
          pause_months: Number(draft.pause_months) || 1,
          downgrade_plan_name: draft.downgrade_plan_name || "",
          downgrade_price_cents: Number(draft.downgrade_price_cents) || 0,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Save failed" }));
        showToast(err.error || "Failed to save rule");
        return;
      }
      showToast(`Saved rule for ${draft.reason_label}`);
      await loadDashboard();
    } finally {
      setSavingRuleId(null);
    }
  }

  async function handleSaveDunningRule(stepNumber: 1 | 2 | 3) {
    const draft = dunningDrafts[stepNumber];
    if (!draft) return;
    setSavingStep(stepNumber);
    try {
      const res = await fetch("/api/dunning/rules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step_number: stepNumber, delay_days: Number(draft.delay_days) || 0, subject: draft.subject, body_template: draft.body_template, active: draft.active }),
      });
      if (!res.ok) { showToast("Failed to update dunning step"); return; }
      showToast(`Updated dunning step ${stepNumber} (Day ${draft.delay_days})`);
      await loadDashboard();
    } finally {
      setSavingStep(null);
    }
  }

  async function handleSimulateWebhook(eventType: "invoice.payment_failed" | "invoice.paid" | "customer.subscription.deleted", replay = false) {
    setSimBusy(true);
    try {
      const payload: Record<string, unknown> = {
        eventType,
        invoiceId: simInvoiceId.trim() || "in_sim_demo_401",
        customerEmail: simEmail.trim() || "billing@launchpad-saas.io",
        amountCents: Math.max(100, Math.round((Number(simAmountDollars) || 149) * 100)),
      };
      if (replay && lastSimEventId) payload.eventId = lastSimEventId;
      const res = await fetch("/api/webhooks/simulate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const json = await res.json();
      setSimOutput(JSON.stringify(json, null, 2));
      if (res.ok) {
        if (!replay && json.result?.eventId) setLastSimEventId(json.result.eventId);
        showToast(json.result?.duplicate ? `Idempotent replay blocked (${json.result.eventId}) — 0 duplicate emails` : `Processed ${eventType} (${json.result?.action})`);
        await loadDashboard();
      } else {
        showToast(json.error || "Simulation failed");
      }
    } finally {
      setSimBusy(false);
    }
  }

  async function handleAdvanceCase(caseId: string) {
    const res = await fetch(`/api/dunning/cases/${caseId}/advance`, { method: "POST" });
    const json = await res.json();
    if (!res.ok) { showToast(json.error || "Could not send next dunning step"); return; }
    showToast(json.message);
    await loadDashboard();
  }

  async function handleRotateKeys() {
    setRotatingKeys(true);
    try {
      const res = await fetch("/api/api-keys/rotate", { method: "POST" });
      const json = await res.json();
      if (res.ok) {
        setRotatedSecret(json.secretKey);
        showToast("Rotated API keys — copy your new secret key below");
        await loadDashboard();
      }
    } finally {
      setRotatingKeys(false);
    }
  }

  function handleCopy(id: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1800);
  }

  if (authNeeded) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-app-page p-6 text-app-ink">
        <form onSubmit={handleAdminLogin} className="w-full max-w-md space-y-4 rounded-[16px] border border-app-hairline bg-app-card p-7 shadow-surface-float">
          <PotstickersLogo tone="app" />
          <h1 className="font-sans text-[22px] font-medium leading-7 text-app-ink">Sign in to dashboard</h1>
          <p className="text-[14px] leading-5 text-app-secondary">
            Enter your <code className="font-mono text-[12px]">POTSTICKERS_ADMIN_TOKEN</code> or secret API key to continue.
          </p>
          {authError && <div role="alert" className="rounded-[8px] border border-negative/20 bg-negative-soft px-3 py-2 text-[13px] text-negative">{authError}</div>}
          <input type="password" value={adminTokenInput} onChange={(e) => setAdminTokenInput(e.target.value)} placeholder="Admin token or secret key" className="h-10 w-full rounded-[8px] border border-app-hairline-strong bg-app-page px-3 text-[14px] text-app-ink focus:border-terracotta/60 focus:bg-app-card focus:outline-none" required />
          <button type="submit" className={`${BTN_TERRA} h-10 w-full text-[14px]`}>Sign in</button>
        </form>
      </div>
    );
  }

  const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3101";
  const publicKey = data?.project.publicKey || "pk_live_potstickers_demo_01";
  const scriptSnippet = `<script src="${origin}/embed.js" async></script>\n<button onclick="Potstickers.openCancelFlow({\n  apiKey: '${publicKey}',\n  customerId: currentUser.stripeCustomerId,\n  customerEmail: currentUser.email,\n  subscriptionId: currentUser.stripeSubscriptionId,\n  planName: 'Growth Plan',\n  mrrCents: 19900,\n  onComplete: (result) => console.log('Retention outcome:', result)\n})">\n  Cancel subscription\n</button>`;
  const reactHookSnippet = `import { useCallback, useEffect } from "react";\n\nexport function usePotstickersCancelFlow(apiKey = "${publicKey}") {\n  useEffect(() => {\n    if (document.getElementById("potstickers-embed")) return;\n    const s = document.createElement("script");\n    s.id = "potstickers-embed";\n    s.src = "${origin}/embed.js";\n    s.async = true;\n    document.body.appendChild(s);\n  }, []);\n\n  return useCallback((params: {\n    customerId: string; customerEmail: string; subscriptionId: string;\n    planName: string; mrrCents: number; onComplete?: (res: unknown) => void;\n  }) => {\n    (window as unknown as { Potstickers?: { openCancelFlow: (o: unknown) => void } })\n      .Potstickers?.openCancelFlow({ apiKey, ...params });\n  }, [apiKey]);\n}`;

  const navItems: Array<{ id: DashboardTab; label: string; icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>; meta?: string }> = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "rules", label: "Offer rules", icon: SlidersHorizontal, meta: data ? String(data.offerRules.filter((r) => r.active).length) : undefined },
    { id: "dunning", label: "Dunning", icon: MailCheck, meta: data ? String(data.metrics.openDunningCount) : undefined },
    { id: "install", label: "Install and keys", icon: Code2 },
  ];

  const activeNav = navItems.find((n) => n.id === tab) ?? navItems[0];
  const ActiveIcon = activeNav.icon;
  const rankedReasons = [...(data?.metrics.reasonBreakdown ?? [])].sort((a, b) => b.total - a.total);
  const maxReasonCount = Math.max(1, ...rankedReasons.map((r) => r.total));

  const statCards = data
    ? [
        { label: "Saved MRR", value: formatCurrencyCents(data.metrics.savedMrrCents), accent: true, sub: <><span className="font-mono text-positive">+18%</span> vs last month</> },
        { label: "Cancel save rate", value: `${data.metrics.saveRatePercent}%`, sub: `${data.metrics.savedSessionsCount} of ${plural(data.metrics.totalCompletedSessions, "attempt", "attempts")} saved` },
        { label: "Recovered failed payments", value: formatCurrencyCents(data.metrics.recoveredDunningCents), sub: `${plural(data.metrics.recoveredDunningCount, "Stripe invoice", "Stripe invoices")} recovered` },
        { label: "At-risk dunning", value: formatCurrencyCents(data.metrics.atRiskDunningCents), sub: `${plural(data.metrics.openDunningCount, "open case", "open cases")} · ${plural(data.metrics.emailsSentCount, "email", "emails")} sent` },
      ]
    : [];

  return (
    <div className="min-h-[100dvh] bg-app-page text-app-ink lg:flex">
      <aside className="hidden w-[248px] shrink-0 flex-col justify-between border-r border-app-hairline bg-app-sidebar lg:flex">
        <div>
          <div className="flex h-14 items-center justify-between border-b border-app-hairline px-4">
            <Link href="/" className={`rounded-[6px] ${RING}`}><PotstickersLogo size={22} tone="app" /></Link>
          </div>
          <div className="px-3 py-4">
            <div className="rounded-[8px] border border-app-hairline bg-app-card px-3 py-2">
              <div title={data?.project.name || "Acme Cloud"} className="truncate text-[13px] font-medium leading-5 text-app-ink">{data?.project.name || "Acme Cloud"}</div>
              <div className="font-mono text-[12px] leading-4 text-app-muted">Stripe {data?.runtime.stripeMode || "simulated"}</div>
            </div>

            <div className="mt-6 mb-2 px-2 text-[12px] leading-4 tracking-[0.01em] text-app-muted">Navigation</div>
            <nav aria-label="Dashboard navigation" className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`flex h-9 w-full items-center justify-between rounded-[8px] px-2.5 text-[14px] transition-[background-color,color,transform] duration-150 ease-unslop active:scale-[0.98] ${RING} ${
                      active ? "border border-app-hairline bg-app-card font-medium text-app-ink shadow-surface-sm" : "border border-transparent font-normal text-app-secondary hover:bg-black/[0.03] hover:text-app-ink"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon size={16} strokeWidth={1.5} className={`shrink-0 ${active ? "text-terracotta" : "text-app-muted"}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.meta !== undefined && <span className="shrink-0 font-mono text-[12px] text-app-muted tabular-nums">{item.meta}</span>}
                  </button>
                );
              })}
            </nav>

            <div className="mt-6 mb-2 px-2 text-[12px] leading-4 tracking-[0.01em] text-app-muted">System</div>
            <div className="space-y-2 px-2 text-[12px]">
              {[
                ["Database", data?.runtime.database.dialect || "sqlite"],
                ["Mail adapter", data?.runtime.mailProvider || "local_outbox"],
                ["Edition", data?.runtime.enterprise.edition || "community"],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-2">
                  <span className="text-app-muted">{k}</span>
                  <span className="truncate font-mono text-app-secondary">{v}</span>
                </div>
              ))}
            </div>

            <div className="mt-6 mb-2 px-2 text-[12px] leading-4 tracking-[0.01em] text-app-muted">Resources</div>
            <div className="space-y-1">
              <Link href="/widget" className={`flex h-9 items-center gap-2.5 rounded-[8px] px-2.5 text-[14px] text-app-secondary transition-colors duration-150 ease-unslop hover:bg-black/[0.03] hover:text-app-ink ${RING}`}>
                <ArrowUpRight size={16} strokeWidth={1.5} className="shrink-0 text-app-muted" /><span>Test cancel widget</span>
              </Link>
              <Link href="/" className={`flex h-9 items-center gap-2.5 rounded-[8px] px-2.5 text-[14px] text-app-secondary transition-colors duration-150 ease-unslop hover:bg-black/[0.03] hover:text-app-ink ${RING}`}>
                <Home size={16} strokeWidth={1.5} className="shrink-0 text-app-muted" /><span>Landing page</span>
              </Link>
            </div>
          </div>
        </div>
        <div className="border-t border-app-hairline px-5 py-4 text-[12px] text-app-muted">Potstickers · AGPL-3.0</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-app-hairline bg-app-card/95 backdrop-blur-sm">
          <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <Link href="/" className={`shrink-0 rounded-[6px] lg:hidden ${RING}`}><PotstickersLogo size={20} showWordmark={false} tone="app" /></Link>
              <ActiveIcon size={16} strokeWidth={1.5} className="hidden shrink-0 text-app-muted lg:block" />
              <span className="truncate text-[14px] font-medium text-app-ink">{activeNav.label}</span>
              <span className="hidden text-app-muted sm:inline" aria-hidden="true">·</span>
              <span className="hidden truncate text-[13px] text-app-muted sm:inline">{data?.project.name || "Acme Cloud"}</span>
            </div>
            <div className="flex shrink-0 items-center gap-4">
              <Link href="/widget" className={`hidden rounded-[4px] text-[13px] text-app-secondary transition-colors duration-150 ease-unslop hover:text-app-ink sm:inline-block ${RING}`}>Test widget</Link>
              <button type="button" onClick={() => void loadDashboard()} className={`inline-flex h-8 items-center gap-2 rounded-[8px] border border-app-hairline-strong bg-app-card px-3 text-[13px] font-medium text-app-ink transition-[background-color,transform] duration-150 ease-unslop hover:bg-app-raised active:scale-[0.98] ${RING}`}>
                <RefreshCw size={14} strokeWidth={1.5} className="shrink-0 text-app-muted" />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          <div className="flex gap-1 overflow-x-auto border-t border-app-hairline px-4 py-1.5 lg:hidden">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`whitespace-nowrap rounded-[6px] px-3 py-1.5 text-[13px] transition-[background-color,color,transform] duration-150 ease-unslop active:scale-[0.98] ${RING} ${
                  tab === item.id ? "bg-app-raised font-medium text-app-ink" : "text-app-secondary hover:text-app-ink"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </header>

        {toast && (
          <div role="status" className="toast-enter fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))] right-4 z-50 max-w-[calc(100vw-2rem)] rounded-[8px] border border-app-hairline bg-app-ink px-4 py-2.5 text-[13px] font-medium text-white shadow-surface-float sm:right-6">
            {toast}
          </div>
        )}

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-6 py-8 pb-[calc(2.5rem+env(safe-area-inset-bottom,0px))] lg:px-8">
          {loading && !data ? (
            /* Height-matched static placeholder prevents CLS jump when telemetry arrives */
            <div className="space-y-6" aria-busy="true" aria-label="Loading retention telemetry">
              <div className="h-8 w-56 rounded-[6px] bg-app-raised" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[0, 1, 2, 3].map((k) => <div key={k} className={`${CARD} h-[124px] p-5`} />)}
              </div>
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                <div className={`${CARD} h-[388px] xl:col-span-8`} />
                <div className={`${CARD} h-[388px] xl:col-span-4`} />
              </div>
            </div>
          ) : data ? (
            <>
              {tab === "overview" && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h1 className="font-sans text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-app-ink">
                      Overview <span className="font-normal text-app-muted">Last 30 days</span>
                    </h1>
                    <div className="font-mono text-[12px] text-app-muted tabular-nums">
                      {plural(data.metrics.totalCompletedSessions, "completed cancel session", "completed cancel sessions")}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {statCards.map((c) => (
                      <div key={c.label} className={`${CARD} min-w-0 p-5`}>
                        <div className="truncate text-[13px] leading-5 text-app-secondary">{c.label}</div>
                        <div title={c.value} className={`mt-3 truncate font-mono text-[26px] sm:text-[30px] font-medium leading-none tabular-nums ${c.accent ? "text-terracotta" : "text-app-ink"}`}>
                          {c.value}
                        </div>
                        <div className="mt-3 truncate text-[12px] leading-4 text-app-muted tabular-nums">{c.sub}</div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                    <div className="min-w-0 xl:col-span-8"><RetentionMrrChart sessions={data.sessions} /></div>
                    <div className={`${CARD} flex min-w-0 flex-col justify-between p-6 xl:col-span-4`}>
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="font-sans text-[16px] font-medium leading-6 text-app-ink">Cancel reasons</h2>
                          <span className="shrink-0 font-mono text-[12px] text-app-muted">Saved share</span>
                        </div>
                        <p className="mt-0.5 text-[13px] leading-5 text-app-secondary">Ranked by exit survey volume</p>
                        <div className="mt-5 space-y-4">
                          {rankedReasons.map((item) => (
                            <div key={item.reason_code}>
                              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                                <span title={item.label} className="min-w-0 truncate text-app-ink">{item.label}</span>
                                <span className="shrink-0 font-mono text-[12px] text-app-muted tabular-nums">{item.saved}/{item.total} · {item.save_rate}%</span>
                              </div>
                              <div className="relative mt-2 h-1 w-full overflow-hidden rounded-full bg-app-raised">
                                <div className="absolute inset-y-0 left-0 rounded-full bg-neutral-300" style={{ width: `${(item.total / maxReasonCount) * 100}%` }} />
                                {item.saved > 0 && <div className="absolute inset-y-0 left-0 rounded-full bg-terracotta" style={{ width: `${(item.saved / maxReasonCount) * 100}%` }} />}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="mt-6 receipt-rule pt-4 flex items-center justify-between text-[12px]">
                        <span className="text-app-muted tabular-nums">{plural(data.offerRules.filter((r) => r.active).length, "active save rule", "active save rules")}</span>
                        <button type="button" onClick={() => setTab("rules")} className={`rounded-[4px] font-medium text-terracotta transition-colors duration-150 ease-unslop hover:text-terracotta-hover active:scale-[0.98] ${RING}`}>Edit rules</button>
                      </div>
                    </div>
                  </div>

                  <div className={`${CARD} overflow-hidden`}>
                    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-app-hairline px-6 py-4">
                      <div className="min-w-0">
                        <h2 className="font-sans text-[16px] font-medium leading-6 text-app-ink">Recent cancel sessions</h2>
                        <p className="text-[13px] leading-5 text-app-secondary">Completed and in-progress customer exit flows</p>
                      </div>
                      <button type="button" onClick={() => setTab("rules")} className={`${BTN_SEC} h-8 px-3`}>Edit offer rules</button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[13px]">
                        <thead>
                          <tr className="border-b border-app-hairline bg-app-page text-[12px] text-app-muted">
                            <th className="whitespace-nowrap px-6 py-3 font-medium">Customer</th>
                            <th className="whitespace-nowrap px-6 py-3 font-medium">Plan</th>
                            <th className="whitespace-nowrap px-6 py-3 font-medium">Exit reason</th>
                            <th className="whitespace-nowrap px-6 py-3 font-medium">Outcome</th>
                            <th className="whitespace-nowrap px-6 py-3 text-right font-medium">Saved MRR</th>
                            <th className="whitespace-nowrap px-6 py-3 font-medium">Stripe ref</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-app-hairline">
                          {data.sessions.length === 0 ? (
                            <tr><td colSpan={6} className="px-6 py-10 text-center text-[13px] text-app-muted">No cancel sessions yet. Launch the widget to test your retention rules.</td></tr>
                          ) : data.sessions.map((s) => {
                            const meta = outcomeMeta(s.outcome);
                            return (
                              <tr key={s.id} className="transition-colors duration-150 ease-unslop hover:bg-app-page/70">
                                <td className="max-w-[260px] px-6 py-3.5">
                                  <div title={s.customer_email} className="truncate font-medium text-app-ink">{s.customer_email}</div>
                                  {s.reason_note && <div title={s.reason_note} className="mt-0.5 truncate text-[12px] text-app-muted">{s.reason_note}</div>}
                                </td>
                                <td className="max-w-[160px] px-6 py-3.5">
                                  <div title={s.plan_name} className="truncate text-app-ink">{s.plan_name}</div>
                                  <div className="font-mono text-[12px] text-app-muted tabular-nums">{formatCurrencyCents(s.mrr_cents)}/mo</div>
                                </td>
                                <td className="whitespace-nowrap px-6 py-3.5 text-app-secondary">{getExitReasonLabel(s.reason_code)}</td>
                                <td className="whitespace-nowrap px-6 py-3.5">
                                  <span className={`inline-flex items-center gap-2 text-[13px] ${meta.text}`}>
                                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`} />
                                    <span>{meta.label}</span>
                                  </span>
                                </td>
                                <td className="whitespace-nowrap px-6 py-3.5 text-right font-mono font-medium text-positive tabular-nums">
                                  {s.saved_mrr_cents > 0 ? formatCurrencyCents(s.saved_mrr_cents) : "—"}
                                </td>
                                <td className="max-w-[200px] px-6 py-3.5 font-mono text-[12px] text-app-muted">
                                  <span title={s.stripe_action_ref || "pending"} className="inline-block max-w-[130px] truncate align-bottom">{s.stripe_action_ref || "pending"}</span>
                                  <span className="ml-1.5 text-app-muted/70">({s.stripe_action_mode})</span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className={`${CARD} p-6`}>
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h2 className="font-sans text-[16px] font-medium leading-6 text-app-ink">Dunning recovery queue</h2>
                        <p className="text-[13px] leading-5 text-app-secondary">Failed invoices tracked via Stripe webhooks</p>
                      </div>
                      <button type="button" onClick={() => setTab("dunning")} className={`rounded-[4px] text-[13px] font-medium text-terracotta transition-colors duration-150 ease-unslop hover:text-terracotta-hover active:scale-[0.98] ${RING}`}>Open webhook simulator</button>
                    </div>
                    <div className="mt-4 divide-y divide-app-hairline border-t border-app-hairline">
                      {data.dunningCases.length === 0 ? (
                        <div className="py-8 text-center text-[13px] text-app-muted">No failed payment cases yet. Fire a simulated webhook in the Dunning tab.</div>
                      ) : data.dunningCases.slice(0, 5).map((dc) => {
                        const status = dunningStatusMeta(dc.status);
                        return (
                          <div key={dc.id} className="flex flex-wrap items-center justify-between gap-4 py-3 text-[13px]">
                            <div className="min-w-0 flex-1">
                              <div title={dc.customer_email} className="truncate font-medium text-app-ink">{dc.customer_email}</div>
                              <div className="truncate font-mono text-[12px] text-app-muted tabular-nums">{dc.stripe_invoice_id} · Step {dc.current_step} of 3</div>
                            </div>
                            <div className="flex shrink-0 items-center gap-6">
                              <span className={`inline-flex items-center gap-2 text-[12px] font-medium ${status.text}`}>
                                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${status.dot}`} /><span>{status.label}</span>
                              </span>
                              <span className="min-w-[4.5rem] whitespace-nowrap text-right font-mono font-medium text-app-ink tabular-nums">
                                {formatCurrencyCents(dc.amount_cents, dc.currency)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {tab === "rules" && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <h1 className="font-sans text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-app-ink">Offer rules</h1>
                      <p className="mt-1.5 text-[14px] leading-5 text-app-secondary">Configure the retention offer shown for each exit survey reason — updates persist to SQLite immediately</p>
                    </div>
                    <Link href="/widget" className={`${BTN_TERRA} gap-2`}>
                      <span>Preview live widget</span><ArrowUpRight size={16} strokeWidth={1.5} className="shrink-0" />
                    </Link>
                  </div>

                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    {data.offerRules.map((rule) => {
                      const draft = ruleDrafts[rule.reason_code] || rule;
                      const update = <K extends keyof OfferRule>(k: K, v: OfferRule[K]) =>
                        setRuleDrafts((prev) => ({ ...prev, [rule.reason_code]: { ...draft, [k]: v } }));
                      return (
                        <div key={rule.id} className={`${CARD} flex min-w-0 flex-col justify-between p-6`}>
                          <div>
                            <div className="flex items-start justify-between gap-4">
                              <div className="min-w-0">
                                <h2 className="truncate font-sans text-[16px] font-medium leading-6 text-app-ink">{draft.reason_label}</h2>
                                <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[12px] text-app-muted">
                                  <span>{draft.reason_code}</span><span aria-hidden="true">·</span><span className="text-terracotta">{offerSummaryText(draft)}</span>
                                </div>
                              </div>
                              <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 text-[13px] text-app-secondary">
                                <input type="checkbox" checked={draft.active} onChange={(e) => update("active", e.target.checked)} className="h-4 w-4 rounded accent-[#B84426]" />
                                <span>Active</span>
                              </label>
                            </div>

                            <div className="mt-4 receipt-rule pt-4 space-y-4">
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div>
                                  <label className="block text-[12px] leading-4 text-app-secondary">Offer type</label>
                                  <select value={draft.offer_type} onChange={(e) => update("offer_type", e.target.value as OfferType)} className={INPUT}>
                                    <option value="discount">Stripe coupon discount</option>
                                    <option value="pause">Pause subscription</option>
                                    <option value="downgrade">Plan downgrade</option>
                                    <option value="feedback">Founder feedback or credit</option>
                                  </select>
                                </div>

                                {(draft.offer_type === "discount" || draft.offer_type === "feedback") && (
                                  <div className="grid grid-cols-2 gap-3">
                                    <div>
                                      <label className="block text-[12px] leading-4 text-app-secondary">Discount %</label>
                                      <input type="number" inputMode="numeric" min={0} max={95} value={draft.discount_percent} onChange={(e) => update("discount_percent", Number(e.target.value))} className={`${INPUT} font-mono tabular-nums`} />
                                    </div>
                                    <div>
                                      <label className="block text-[12px] leading-4 text-app-secondary">Months</label>
                                      <input type="number" inputMode="numeric" min={1} max={24} value={draft.duration_months || 1} onChange={(e) => update("duration_months", Number(e.target.value))} className={`${INPUT} font-mono tabular-nums`} />
                                    </div>
                                  </div>
                                )}

                                {draft.offer_type === "pause" && (
                                  <div>
                                    <label className="block text-[12px] leading-4 text-app-secondary">Pause months (1–6)</label>
                                    <input type="number" inputMode="numeric" min={1} max={6} value={draft.pause_months || 1} onChange={(e) => update("pause_months", Number(e.target.value))} className={`${INPUT} font-mono tabular-nums`} />
                                  </div>
                                )}

                                {draft.offer_type === "downgrade" && (
                                  <div className="grid grid-cols-2 gap-3">
                                    <div>
                                      <label className="block text-[12px] leading-4 text-app-secondary">Plan name</label>
                                      <input type="text" value={draft.downgrade_plan_name} onChange={(e) => update("downgrade_plan_name", e.target.value)} className={INPUT} />
                                    </div>
                                    <div>
                                      <label className="block text-[12px] leading-4 text-app-secondary">Price (cents)</label>
                                      <input type="number" inputMode="numeric" min={0} value={draft.downgrade_price_cents} onChange={(e) => update("downgrade_price_cents", Number(e.target.value))} className={`${INPUT} font-mono tabular-nums`} />
                                    </div>
                                  </div>
                                )}
                              </div>

                              <div>
                                <label className="block text-[12px] leading-4 text-app-secondary">Offer headline</label>
                                <input type="text" value={draft.headline} onChange={(e) => update("headline", e.target.value)} className={INPUT} />
                              </div>
                              <div>
                                <label className="block text-[12px] leading-4 text-app-secondary">Offer description</label>
                                <textarea rows={2} value={draft.description} onChange={(e) => update("description", e.target.value)} className={TEXTAREA} />
                              </div>
                            </div>
                          </div>

                          <div className="mt-4 flex items-end justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <label className="block text-[12px] leading-4 text-app-secondary">Button label</label>
                              <input type="text" value={draft.cta_label} onChange={(e) => update("cta_label", e.target.value)} className={INPUT} />
                            </div>
                            <button type="button" disabled={savingRuleId === rule.reason_code} onClick={() => void handleSaveOfferRule(rule.reason_code)} className={`${BTN_DARK} min-w-[96px] shrink-0`}>
                              {savingRuleId === rule.reason_code ? "Saving" : "Save rule"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {tab === "dunning" && (
                <div className="space-y-6">
                  <div>
                    <h1 className="font-sans text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-app-ink">Dunning and webhooks</h1>
                    <p className="mt-1.5 text-[14px] leading-5 text-app-secondary">Test HMAC-signed Stripe webhook delivery, replay idempotency, and your 3-step recovery sequence</p>
                  </div>

                  <div className={`${CARD} p-6`}>
                    <h2 className="font-sans text-[16px] font-medium leading-6 text-app-ink">Stripe webhook simulator</h2>
                    <p className="mt-0.5 text-[13px] leading-5 text-app-secondary">
                      Fires real <code className="font-mono text-[12px] text-app-ink">stripe-signature</code> HMAC-SHA256 signed payloads through the webhook pipeline
                    </p>
                    <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div>
                        <label className="block text-[12px] leading-4 text-app-secondary">Customer email</label>
                        <input type="email" value={simEmail} onChange={(e) => setSimEmail(e.target.value)} className={INPUT} />
                      </div>
                      <div>
                        <label className="block text-[12px] leading-4 text-app-secondary">Stripe invoice ID</label>
                        <input type="text" value={simInvoiceId} onChange={(e) => setSimInvoiceId(e.target.value)} className={`${INPUT} font-mono`} />
                      </div>
                      <div>
                        <label className="block text-[12px] leading-4 text-app-secondary">Invoice amount (USD)</label>
                        <input type="number" inputMode="numeric" min={1} value={simAmountDollars} onChange={(e) => setSimAmountDollars(e.target.value)} className={`${INPUT} font-mono tabular-nums`} />
                      </div>
                    </div>
                    <div className="mt-5 flex flex-wrap items-center gap-2.5">
                      <button type="button" disabled={simBusy} onClick={() => void handleSimulateWebhook("invoice.payment_failed")} className={BTN_TERRA}>Fire payment_failed</button>
                      <button type="button" disabled={simBusy || !lastSimEventId} onClick={() => void handleSimulateWebhook("invoice.payment_failed", true)} className={BTN_SEC}>Replay event ID</button>
                      <button type="button" disabled={simBusy} onClick={() => void handleSimulateWebhook("invoice.paid")} className={BTN_SEC}>Fire invoice.paid</button>
                      <button type="button" disabled={simBusy} onClick={() => void handleSimulateWebhook("customer.subscription.deleted")} className={`${BTN_SEC} font-normal text-app-secondary`}>Fire subscription.deleted</button>
                    </div>
                    {simOutput && <pre className="mt-4 max-h-56 overflow-auto rounded-[8px] bg-app-ink p-4 font-mono text-[12px] leading-5 text-neutral-100">{simOutput}</pre>}
                  </div>

                  <div>
                    <h2 className="font-sans text-[16px] font-medium leading-6 text-app-ink">3-step recovery sequence</h2>
                    <p className="mt-0.5 text-[13px] leading-5 text-app-secondary">
                      Template variables: {["{{customer_email}}", "{{amount}}", "{{invoice_id}}", "{{update_payment_url}}", "{{company_name}}"].map((v, i) => (
                        <React.Fragment key={v}>{i > 0 && ", "}<code className="font-mono text-[12px]">{v}</code></React.Fragment>
                      ))}
                    </p>
                    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
                      {data.dunningRules.map((dr) => {
                        const draft = dunningDrafts[dr.step_number] || dr;
                        const updateStep = <K extends keyof DunningRule>(k: K, v: DunningRule[K]) =>
                          setDunningDrafts((prev) => ({ ...prev, [dr.step_number]: { ...draft, [k]: v } }));
                        return (
                          <div key={dr.id} className={`${CARD} space-y-4 p-5`}>
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-[12px] font-medium text-app-ink tabular-nums">Step {dr.step_number} · Day {draft.delay_days}</span>
                              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-app-secondary">
                                <input type="checkbox" checked={draft.active} onChange={(e) => updateStep("active", e.target.checked)} className="h-3.5 w-3.5 rounded accent-[#B84426]" />
                                <span>Active</span>
                              </label>
                            </div>
                            <div>
                              <label className="block text-[12px] leading-4 text-app-secondary">Delay (days)</label>
                              <input type="number" inputMode="numeric" min={0} max={30} value={draft.delay_days} onChange={(e) => updateStep("delay_days", Number(e.target.value))} className={`${INPUT} w-24 font-mono tabular-nums`} />
                            </div>
                            <div>
                              <label className="block text-[12px] leading-4 text-app-secondary">Email subject</label>
                              <input type="text" value={draft.subject} onChange={(e) => updateStep("subject", e.target.value)} className={INPUT} />
                            </div>
                            <div>
                              <label className="block text-[12px] leading-4 text-app-secondary">Body template</label>
                              <textarea rows={5} value={draft.body_template} onChange={(e) => updateStep("body_template", e.target.value)} className={`${TEXTAREA} font-mono text-[12px]`} />
                            </div>
                            <button type="button" disabled={savingStep === dr.step_number} onClick={() => void handleSaveDunningRule(dr.step_number)} className={`${BTN_DARK} w-full`}>
                              {savingStep === dr.step_number ? "Saving" : `Save step ${dr.step_number}`}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <div className={`${CARD} min-w-0 p-6`}>
                      <h2 className="font-sans text-[16px] font-medium leading-6 text-app-ink">Dunning cases</h2>
                      <div className="mt-4 space-y-3">
                        {data.dunningCases.length === 0 ? (
                          <p className="py-6 text-center text-[13px] text-app-muted">No dunning cases recorded yet.</p>
                        ) : data.dunningCases.map((dc) => {
                          const status = dunningStatusMeta(dc.status);
                          return (
                            <div key={dc.id} className="rounded-[8px] border border-app-hairline bg-app-page p-4 text-[13px]">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div title={dc.customer_email} className="truncate font-medium text-app-ink">{dc.customer_email}</div>
                                  <div className="mt-0.5 truncate font-mono text-[12px] text-app-muted tabular-nums">
                                    {dc.stripe_invoice_id} · {formatCurrencyCents(dc.amount_cents, dc.currency)} · {dc.failure_reason}
                                  </div>
                                </div>
                                <span className={`inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium tabular-nums ${status.text}`}>
                                  <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
                                  <span>{status.label} ({dc.current_step}/3)</span>
                                </span>
                              </div>
                              {dc.status === "open" && dc.current_step < 3 && (
                                <div className="mt-3 flex justify-end">
                                  <button type="button" onClick={() => void handleAdvanceCase(dc.id)} className={`inline-flex h-8 items-center rounded-[6px] border border-terracotta/40 bg-terracotta-soft px-3 text-[12px] font-medium text-terracotta transition-[background-color,color,transform] duration-150 ease-unslop hover:bg-terracotta hover:text-white active:scale-[0.98] ${RING}`}>
                                    Send step {dc.current_step + 1} reminder
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className={`${CARD} min-w-0 p-6`}>
                      <div className="flex items-center justify-between">
                        <h2 className="font-sans text-[16px] font-medium leading-6 text-app-ink">Local email outbox</h2>
                        <span className="font-mono text-[12px] text-app-muted tabular-nums">{data.emailOutbox.length} sent</span>
                      </div>
                      <div className="mt-4 max-h-[420px] space-y-3 overflow-y-auto overscroll-contain pr-1">
                        {data.emailOutbox.length === 0 ? (
                          <p className="py-6 text-center text-[13px] text-app-muted">No recovery emails sent yet.</p>
                        ) : data.emailOutbox.map((mail) => (
                          <div key={mail.id} className="rounded-[8px] border border-app-hairline bg-app-page p-4 text-[13px]">
                            <div className="flex items-start justify-between gap-2">
                              <span className="min-w-0 flex-1 font-medium text-app-ink [overflow-wrap:anywhere]">{mail.subject}</span>
                              <span className="shrink-0 font-mono text-[12px] text-app-muted">Step {mail.step_number}</span>
                            </div>
                            <div className="mt-1 truncate font-mono text-[12px] text-app-muted">To: {mail.to_email} · {mail.provider}</div>
                            <pre className="mt-2.5 whitespace-pre-wrap [overflow-wrap:anywhere] rounded-[6px] border border-app-hairline bg-app-card p-3 font-sans text-[12px] leading-5 text-app-secondary">{mail.body}</pre>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {tab === "install" && (
                <div className="space-y-6">
                  <div>
                    <h1 className="font-sans text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-app-ink">Install and API keys</h1>
                    <p className="mt-1.5 text-[14px] leading-5 text-app-secondary">Drop the cancel modal into your billing page and point Stripe webhooks to your endpoint</p>
                  </div>

                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    {[
                      { id: "script", eyebrow: "Option 1 · Vanilla script", title: "Drop-in script snippet", code: scriptSnippet },
                      { id: "react", eyebrow: "Option 2 · React or Next.js", title: "usePotstickersCancelFlow hook", code: reactHookSnippet },
                    ].map((s) => (
                      <div key={s.id} className={`${CARD} min-w-0 p-6`}>
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[12px] text-app-muted">{s.eyebrow}</div>
                            <h2 className="mt-1 truncate font-sans text-[16px] font-medium text-app-ink">{s.title}</h2>
                          </div>
                          <CopyButton copied={copiedId === s.id} onClick={() => handleCopy(s.id, s.code)} />
                        </div>
                        <pre className="mt-4 overflow-x-auto rounded-[8px] bg-app-ink p-4 font-mono text-[12px] leading-5 text-neutral-100">{s.code}</pre>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <div className={`${CARD} min-w-0 space-y-4 p-6`}>
                      <h2 className="font-sans text-[16px] font-medium text-app-ink">API keys and rotation</h2>
                      <div className="space-y-3 text-[13px]">
                        <div className="rounded-[8px] border border-app-hairline bg-app-page p-4">
                          <div className="text-[12px] text-app-muted">Publishable widget key (client-safe)</div>
                          <div className="mt-1.5 flex items-center justify-between gap-2">
                            <code className="min-w-0 truncate font-mono text-[13px] text-app-ink">{data.project.publicKey}</code>
                            <button type="button" onClick={() => handleCopy("pk", data.project.publicKey)} className={`min-w-[46px] shrink-0 text-right text-[12px] font-medium text-terracotta hover:text-terracotta-hover active:scale-[0.98] ${RING}`}>
                              {copiedId === "pk" ? "Copied" : "Copy"}
                            </button>
                          </div>
                        </div>
                        <div className="rounded-[8px] border border-app-hairline bg-app-page p-4">
                          <div className="text-[12px] text-app-muted">Secret management key (SHA-256 hashed at rest)</div>
                          <div className="mt-1.5 truncate font-mono text-[13px] text-app-ink">{data.project.apiKeyPrefix}</div>
                        </div>
                      </div>
                      {rotatedSecret && (
                        <div className="rounded-[8px] border border-positive/25 bg-positive-soft p-4 text-[13px]">
                          <div className="font-medium text-positive">New secret key (shown once)</div>
                          <div className="mt-1.5 flex items-center justify-between gap-2">
                            <code className="min-w-0 break-all font-mono text-[12px] text-app-ink">{rotatedSecret}</code>
                            <button type="button" onClick={() => handleCopy("sk", rotatedSecret)} className={`min-w-[46px] shrink-0 text-right text-[12px] font-medium text-positive hover:underline ${RING}`}>
                              {copiedId === "sk" ? "Copied" : "Copy"}
                            </button>
                          </div>
                        </div>
                      )}
                      <button type="button" disabled={rotatingKeys} onClick={() => void handleRotateKeys()} className={`inline-flex h-9 min-w-[136px] items-center justify-center rounded-[8px] border border-terracotta/40 bg-terracotta-soft px-4 text-[13px] font-medium text-terracotta transition-[background-color,color,transform] duration-150 ease-unslop hover:bg-terracotta hover:text-white active:scale-[0.98] disabled:opacity-60 ${RING}`}>
                        {rotatingKeys ? "Rotating" : "Rotate API keys"}
                      </button>
                    </div>

                    <div className={`${CARD} min-w-0 space-y-4 p-6`}>
                      <h2 className="font-sans text-[16px] font-medium text-app-ink">Stripe webhook endpoint</h2>
                      <p className="text-[13px] leading-5 text-app-secondary">
                        Configure your Stripe webhook destination to the URL below and set <code className="font-mono text-[12px] text-app-ink">STRIPE_WEBHOOK_SECRET</code> in your environment. Every payload is verified with HMAC-SHA256 and deduplicated by Stripe event ID.
                      </p>
                      <div className="overflow-x-auto rounded-[8px] border border-app-hairline bg-app-page px-4 py-3 font-mono text-[13px] text-app-ink">
                        POST {origin}/api/webhooks/stripe
                      </div>
                      <div className="space-y-2 text-[13px] text-app-secondary">
                        <div className="font-medium text-app-ink">Subscribed Stripe events</div>
                        <ul className="space-y-1 font-mono text-[12px] text-app-muted">
                          <li>invoice.payment_failed</li>
                          <li>invoice.paid</li>
                          <li>customer.subscription.deleted</li>
                        </ul>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}
