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
    database: {
      dialect: string;
      configuredPathOrUrl: string;
      postgresReady: boolean;
    };
    enterprise: {
      licensed: boolean;
      edition: string;
      licenseHint: string;
    };
  };
}

type DashboardTab = "overview" | "rules" | "dunning" | "install";

function outcomeMeta(outcome: CancelSession["outcome"]) {
  switch (outcome) {
    case "saved_discount":
      return { label: "Saved · Discount", dot: "bg-positive", text: "text-app-ink" };
    case "saved_pause":
      return { label: "Saved · Pause", dot: "bg-positive", text: "text-app-ink" };
    case "saved_downgrade":
      return { label: "Saved · Downgrade", dot: "bg-terracotta", text: "text-app-ink" };
    case "saved_feedback":
      return { label: "Saved · Feedback", dot: "bg-positive", text: "text-app-ink" };
    case "canceled":
      return { label: "Canceled", dot: "bg-neutral-400", text: "text-app-secondary" };
    default:
      return { label: "Started", dot: "bg-neutral-300", text: "text-app-muted" };
  }
}

function dunningStatusMeta(status: DunningCase["status"]) {
  if (status === "recovered") {
    return { label: "Recovered", dot: "bg-positive", text: "text-positive" };
  }
  if (status === "open") {
    return { label: "Open", dot: "bg-terracotta", text: "text-terracotta" };
  }
  return { label: "Canceled", dot: "bg-neutral-400", text: "text-app-muted" };
}

function offerSummaryText(rule: OfferRule): string {
  switch (rule.offer_type) {
    case "discount":
      return `${rule.discount_percent}% off · ${rule.duration_months} mo`;
    case "pause":
      return `Pause · ${rule.pause_months} mo`;
    case "downgrade":
      return `${rule.downgrade_plan_name || "Starter"} · ${formatCurrencyCents(rule.downgrade_price_cents)}/mo`;
    case "feedback":
      return rule.discount_percent > 0
        ? `Founder credit · ${rule.discount_percent}% off`
        : "Founder follow-up";
  }
}

export function DashboardClient({ initialTab = "overview" }: { initialTab?: DashboardTab }) {
  const [tab, setTab] = useState<DashboardTab>(initialTab);
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [adminTokenInput, setAdminTokenInput] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Rule editor local drafts
  const [ruleDrafts, setRuleDrafts] = useState<Record<string, OfferRule>>({});
  const [savingRuleId, setSavingRuleId] = useState<string | null>(null);

  // Dunning rules local drafts
  const [dunningDrafts, setDunningDrafts] = useState<Record<number, DunningRule>>({});
  const [savingStep, setSavingStep] = useState<number | null>(null);

  // Webhook simulator state
  const [simEmail, setSimEmail] = useState("billing@launchpad-saas.io");
  const [simInvoiceId, setSimInvoiceId] = useState("in_sim_demo_401");
  const [simAmountDollars, setSimAmountDollars] = useState("149");
  const [lastSimEventId, setLastSimEventId] = useState<string | null>(null);
  const [simOutput, setSimOutput] = useState<string | null>(null);
  const [simBusy, setSimBusy] = useState(false);

  // Key rotation state
  const [rotatedSecret, setRotatedSecret] = useState<string | null>(null);
  const [rotatingKeys, setRotatingKeys] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3500);
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      let res = await fetch("/api/dashboard", { cache: "no-store" });
      if (res.status === 401) {
        const boot = await fetch("/api/auth/session", { method: "POST" });
        if (boot.ok) {
          res = await fetch("/api/dashboard", { cache: "no-store" });
        } else {
          setAuthNeeded(true);
          setLoading(false);
          return;
        }
      }
      if (!res.ok) {
        throw new Error("Failed to load dashboard");
      }
      const json = (await res.json()) as DashboardPayload;
      setData(json);
      setAuthNeeded(false);

      const nextRuleDrafts: Record<string, OfferRule> = {};
      for (const r of json.offerRules) {
        nextRuleDrafts[r.reason_code] = r;
      }
      setRuleDrafts(nextRuleDrafts);

      const nextDunningDrafts: Record<number, DunningRule> = {};
      for (const dr of json.dunningRules) {
        nextDunningDrafts[dr.step_number] = dr;
      }
      setDunningDrafts(nextDunningDrafts);
    } catch {
      showToast("Could not refresh dashboard data");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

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
          reason_code: draft.reason_code,
          reason_label: draft.reason_label,
          offer_type: draft.offer_type,
          headline: draft.headline,
          description: draft.description,
          cta_label: draft.cta_label,
          discount_percent: Number(draft.discount_percent) || 0,
          duration_months: Number(draft.duration_months) || 1,
          pause_months: Number(draft.pause_months) || 1,
          downgrade_plan_name: draft.downgrade_plan_name || "",
          downgrade_price_cents: Number(draft.downgrade_price_cents) || 0,
          active: draft.active,
          priority: draft.priority,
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
        body: JSON.stringify({
          step_number: stepNumber,
          delay_days: Number(draft.delay_days) || 0,
          subject: draft.subject,
          body_template: draft.body_template,
          active: draft.active,
        }),
      });
      if (!res.ok) {
        showToast("Failed to update dunning step");
        return;
      }
      showToast(`Updated dunning step ${stepNumber} (Day ${draft.delay_days})`);
      await loadDashboard();
    } finally {
      setSavingStep(null);
    }
  }

  async function handleSimulateWebhook(
    eventType: "invoice.payment_failed" | "invoice.paid" | "customer.subscription.deleted",
    replayPreviousEventId = false
  ) {
    setSimBusy(true);
    try {
      const amountCents = Math.max(100, Math.round((Number(simAmountDollars) || 149) * 100));
      const payload: Record<string, unknown> = {
        eventType,
        invoiceId: simInvoiceId.trim() || "in_sim_demo_401",
        customerEmail: simEmail.trim() || "billing@launchpad-saas.io",
        amountCents,
      };
      if (replayPreviousEventId && lastSimEventId) {
        payload.eventId = lastSimEventId;
      }

      const res = await fetch("/api/webhooks/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      setSimOutput(JSON.stringify(json, null, 2));
      if (res.ok) {
        if (!replayPreviousEventId && json.result?.eventId) {
          setLastSimEventId(json.result.eventId);
        }
        showToast(
          json.result?.duplicate
            ? `Idempotent replay blocked (${json.result.eventId}) — 0 duplicate emails`
            : `Processed ${eventType} (${json.result?.action})`
        );
        await loadDashboard();
      } else {
        showToast(json.error || "Simulation failed");
      }
    } finally {
      setSimBusy(false);
    }
  }

  async function handleAdvanceCase(caseId: string) {
    const res = await fetch(`/api/dunning/cases/${caseId}/advance`, {
      method: "POST",
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || "Could not send next dunning step");
      return;
    }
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
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1800);
  }

  if (authNeeded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-app-page p-6 text-app-ink">
        <form
          onSubmit={handleAdminLogin}
          className="w-full max-w-md space-y-4 rounded-[16px] border border-app-hairline bg-app-card p-7 shadow-surface-float"
        >
          <PotstickersLogo tone="app" />
          <h1 className="font-sans text-[22px] font-medium leading-7 text-app-ink">
            Sign in to dashboard
          </h1>
          <p className="text-[14px] leading-5 text-app-secondary">
            Enter your <code className="font-mono text-[12px]">POTSTICKERS_ADMIN_TOKEN</code> or
            secret API key to continue.
          </p>
          {authError && (
            <div className="rounded-[8px] border border-negative/20 bg-negative-soft px-3 py-2 text-[13px] text-negative">
              {authError}
            </div>
          )}
          <input
            type="password"
            value={adminTokenInput}
            onChange={(e) => setAdminTokenInput(e.target.value)}
            placeholder="Admin token or secret key"
            className="h-10 w-full rounded-[8px] border border-app-hairline-strong bg-app-page px-3 text-[14px] text-app-ink focus:border-terracotta/60 focus:bg-app-card focus:outline-none"
            required
          />
          <button
            type="submit"
            className="inline-flex h-10 w-full items-center justify-center rounded-[8px] bg-terracotta text-[14px] font-medium text-white transition-[background-color,transform] duration-150 ease-unslop hover:bg-terracotta-hover active:scale-[0.98]"
          >
            Sign in
          </button>
        </form>
      </div>
    );
  }

  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:3101";
  const publicKey = data?.project.publicKey || "pk_live_potstickers_demo_01";

  const scriptSnippet = `<script src="${origin}/embed.js" async></script>
<button onclick="Potstickers.openCancelFlow({
  apiKey: '${publicKey}',
  customerId: currentUser.stripeCustomerId,
  customerEmail: currentUser.email,
  subscriptionId: currentUser.stripeSubscriptionId,
  planName: 'Growth Plan',
  mrrCents: 19900,
  onComplete: (result) => console.log('Retention outcome:', result)
})">
  Cancel subscription
</button>`;

  const reactHookSnippet = `import { useCallback, useEffect } from "react";

export function usePotstickersCancelFlow(apiKey = "${publicKey}") {
  useEffect(() => {
    if (document.getElementById("potstickers-embed")) return;
    const s = document.createElement("script");
    s.id = "potstickers-embed";
    s.src = "${origin}/embed.js";
    s.async = true;
    document.body.appendChild(s);
  }, []);

  return useCallback((params: {
    customerId: string;
    customerEmail: string;
    subscriptionId: string;
    planName: string;
    mrrCents: number;
    onComplete?: (res: unknown) => void;
  }) => {
    (window as unknown as { Potstickers?: { openCancelFlow: (o: unknown) => void } })
      .Potstickers?.openCancelFlow({ apiKey, ...params });
  }, [apiKey]);
}`;

  const navItems: Array<{
    id: DashboardTab;
    label: string;
    icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
    meta?: string;
  }> = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    {
      id: "rules",
      label: "Offer rules",
      icon: SlidersHorizontal,
      meta: data ? String(data.offerRules.filter((r) => r.active).length) : undefined,
    },
    {
      id: "dunning",
      label: "Dunning",
      icon: MailCheck,
      meta: data ? String(data.metrics.openDunningCount) : undefined,
    },
    { id: "install", label: "Install and keys", icon: Code2 },
  ];

  const activeNav = navItems.find((n) => n.id === tab) ?? navItems[0];
  const ActiveIcon = activeNav.icon;

  const rankedReasons = [...(data?.metrics.reasonBreakdown ?? [])].sort(
    (a, b) => b.total - a.total
  );
  const maxReasonCount = Math.max(1, ...rankedReasons.map((r) => r.total));

  return (
    <div className="min-h-screen bg-app-page text-app-ink lg:flex">
      {/* Desktop Left Sidebar (248px fixed) */}
      <aside className="hidden w-[248px] shrink-0 flex-col justify-between border-r border-app-hairline bg-app-sidebar lg:flex">
        <div>
          {/* Brand Row */}
          <div className="flex h-14 items-center justify-between border-b border-app-hairline px-4">
            <Link
              href="/"
              className="rounded-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/35"
            >
              <PotstickersLogo size={22} tone="app" />
            </Link>
          </div>

          <div className="px-3 py-4">
            {/* Workspace identifier */}
            <div className="rounded-[8px] border border-app-hairline bg-app-card px-3 py-2">
              <div className="text-[13px] font-medium leading-5 text-app-ink">
                {data?.project.name || "Acme Cloud"}
              </div>
              <div className="font-mono text-[12px] leading-4 text-app-muted">
                Stripe {data?.runtime.stripeMode || "simulated"}
              </div>
            </div>

            {/* Navigation Group: 24px above, 8px below */}
            <div className="mt-6 mb-2 px-2 text-[12px] leading-4 tracking-[0.01em] text-app-muted">
              Navigation
            </div>
            <nav aria-label="Dashboard navigation" className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`flex h-9 w-full items-center justify-between rounded-[8px] px-2.5 text-[14px] transition-colors duration-150 ease-unslop focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/35 ${
                      active
                        ? "border border-app-hairline bg-app-card font-medium text-app-ink shadow-surface-sm"
                        : "border border-transparent font-normal text-app-secondary hover:bg-black/[0.03] hover:text-app-ink"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        size={16}
                        strokeWidth={1.5}
                        className={active ? "text-terracotta" : "text-app-muted"}
                      />
                      <span>{item.label}</span>
                    </span>
                    {item.meta !== undefined && (
                      <span className="font-mono text-[12px] text-app-muted tabular-nums">
                        {item.meta}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* System Group */}
            <div className="mt-6 mb-2 px-2 text-[12px] leading-4 tracking-[0.01em] text-app-muted">
              System
            </div>
            <div className="space-y-2 px-2 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="text-app-muted">Database</span>
                <span className="font-mono text-app-secondary">
                  {data?.runtime.database.dialect || "sqlite"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-app-muted">Mail adapter</span>
                <span className="font-mono text-app-secondary">
                  {data?.runtime.mailProvider || "local_outbox"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-app-muted">Edition</span>
                <span className="font-mono text-app-secondary">
                  {data?.runtime.enterprise.edition || "community"}
                </span>
              </div>
            </div>

            {/* Resources Group */}
            <div className="mt-6 mb-2 px-2 text-[12px] leading-4 tracking-[0.01em] text-app-muted">
              Resources
            </div>
            <div className="space-y-1">
              <Link
                href="/widget"
                className="flex h-9 items-center gap-2.5 rounded-[8px] px-2.5 text-[14px] text-app-secondary transition-colors duration-150 ease-unslop hover:bg-black/[0.03] hover:text-app-ink"
              >
                <ArrowUpRight size={16} strokeWidth={1.5} className="text-app-muted" />
                <span>Test cancel widget</span>
              </Link>
              <Link
                href="/"
                className="flex h-9 items-center gap-2.5 rounded-[8px] px-2.5 text-[14px] text-app-secondary transition-colors duration-150 ease-unslop hover:bg-black/[0.03] hover:text-app-ink"
              >
                <Home size={16} strokeWidth={1.5} className="text-app-muted" />
                <span>Landing page</span>
              </Link>
            </div>
          </div>
        </div>

        <div className="border-t border-app-hairline px-5 py-4 text-[12px] text-app-muted">
          Potstickers · AGPL-3.0
        </div>
      </aside>

      {/* Main Fluid Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar (56px) */}
        <header className="sticky top-0 z-20 border-b border-app-hairline bg-app-card/95 backdrop-blur-sm">
          <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between px-6 lg:px-8">
            <div className="flex items-center gap-2.5">
              <Link href="/" className="lg:hidden">
                <PotstickersLogo size={20} showWordmark={false} tone="app" />
              </Link>
              <ActiveIcon size={16} strokeWidth={1.5} className="hidden text-app-muted lg:block" />
              <span className="text-[14px] font-medium text-app-ink">{activeNav.label}</span>
              <span className="hidden text-app-muted sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="hidden text-[13px] text-app-muted sm:inline">
                {data?.project.name || "Acme Cloud"}
              </span>
            </div>

            <div className="flex items-center gap-4">
              <Link
                href="/widget"
                className="hidden text-[13px] text-app-secondary transition-colors duration-150 ease-unslop hover:text-app-ink sm:inline-block"
              >
                Test widget
              </Link>
              <button
                type="button"
                onClick={() => void loadDashboard()}
                className="inline-flex h-8 items-center gap-2 rounded-[8px] border border-app-hairline-strong bg-app-card px-3 text-[13px] font-medium text-app-ink transition-[background-color,transform] duration-150 ease-unslop hover:bg-app-raised active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/35"
              >
                <RefreshCw size={14} strokeWidth={1.5} className="text-app-muted" />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* Mobile horizontal tab strip */}
          <div className="flex gap-1 overflow-x-auto border-t border-app-hairline px-4 py-1.5 lg:hidden">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`whitespace-nowrap rounded-[6px] px-3 py-1.5 text-[13px] transition-colors duration-150 ease-unslop ${
                    active
                      ? "bg-app-raised font-medium text-app-ink"
                      : "text-app-secondary hover:text-app-ink"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </header>

        {/* Quiet Toast Notification */}
        {toast && (
          <div
            role="status"
            className="fixed bottom-6 right-6 z-50 rounded-[8px] border border-app-hairline bg-app-ink px-4 py-2.5 text-[13px] font-medium text-white shadow-surface-float"
          >
            {toast}
          </div>
        )}

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-6 py-8 lg:px-8">
          {loading && !data ? (
            <div className="rounded-[12px] border border-app-hairline bg-app-card p-10 text-center text-[14px] text-app-secondary">
              Loading retention telemetry
            </div>
          ) : data ? (
            <>
              {/* OVERVIEW TAB */}
              {tab === "overview" && (
                <div className="space-y-6">
                  {/* Page Header */}
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h1 className="font-sans text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-app-ink">
                      Overview{" "}
                      <span className="font-normal text-app-muted">Last 30 days</span>
                    </h1>
                    <div className="font-mono text-[12px] text-app-muted tabular-nums">
                      {data.metrics.totalCompletedSessions} completed cancel sessions
                    </div>
                  </div>

                  {/* 4 Compact Numbers-Only Stat Cards */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <div className="rounded-[12px] border border-app-hairline bg-app-card p-5 shadow-app-card">
                      <div className="text-[13px] leading-5 text-app-secondary">Saved MRR</div>
                      <div className="mt-3 font-mono text-[30px] font-medium leading-none text-terracotta tabular-nums">
                        {formatCurrencyCents(data.metrics.savedMrrCents)}
                      </div>
                      <div className="mt-3 text-[12px] leading-4 text-app-muted">
                        <span className="font-mono text-positive">+18%</span> vs last month
                      </div>
                    </div>

                    <div className="rounded-[12px] border border-app-hairline bg-app-card p-5 shadow-app-card">
                      <div className="text-[13px] leading-5 text-app-secondary">
                        Cancel save rate
                      </div>
                      <div className="mt-3 font-mono text-[30px] font-medium leading-none text-app-ink tabular-nums">
                        {data.metrics.saveRatePercent}%
                      </div>
                      <div className="mt-3 text-[12px] leading-4 text-app-muted tabular-nums">
                        {data.metrics.savedSessionsCount} of {data.metrics.totalCompletedSessions}{" "}
                        attempts saved
                      </div>
                    </div>

                    <div className="rounded-[12px] border border-app-hairline bg-app-card p-5 shadow-app-card">
                      <div className="text-[13px] leading-5 text-app-secondary">
                        Recovered failed payments
                      </div>
                      <div className="mt-3 font-mono text-[30px] font-medium leading-none text-app-ink tabular-nums">
                        {formatCurrencyCents(data.metrics.recoveredDunningCents)}
                      </div>
                      <div className="mt-3 text-[12px] leading-4 text-app-muted tabular-nums">
                        {data.metrics.recoveredDunningCount} Stripe invoices recovered
                      </div>
                    </div>

                    <div className="rounded-[12px] border border-app-hairline bg-app-card p-5 shadow-app-card">
                      <div className="text-[13px] leading-5 text-app-secondary">
                        At-risk dunning
                      </div>
                      <div className="mt-3 font-mono text-[30px] font-medium leading-none text-app-ink tabular-nums">
                        {formatCurrencyCents(data.metrics.atRiskDunningCents)}
                      </div>
                      <div className="mt-3 text-[12px] leading-4 text-app-muted tabular-nums">
                        {data.metrics.openDunningCount} open{" "}
                        {data.metrics.openDunningCount === 1 ? "case" : "cases"} ·{" "}
                        {data.metrics.emailsSentCount} emails sent
                      </div>
                    </div>
                  </div>

                  {/* Asymmetric Data Row: Wide Primary Chart (8 cols) + Narrow Ranked Reasons List (4 cols) */}
                  <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                    <div className="xl:col-span-8">
                      <RetentionMrrChart sessions={data.sessions} />
                    </div>

                    <div className="flex flex-col justify-between rounded-[12px] border border-app-hairline bg-app-card p-6 shadow-app-card xl:col-span-4">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="font-sans text-[16px] font-medium leading-6 text-app-ink">
                            Cancel reasons
                          </h2>
                          <span className="font-mono text-[12px] text-app-muted">Saved share</span>
                        </div>
                        <p className="mt-0.5 text-[13px] leading-5 text-app-secondary">
                          Ranked by exit survey volume
                        </p>

                        <div className="mt-5 space-y-4">
                          {rankedReasons.map((item) => {
                            const totalPct = (item.total / maxReasonCount) * 100;
                            const savedPct = (item.saved / maxReasonCount) * 100;
                            return (
                              <div key={item.reason_code}>
                                <div className="flex items-baseline justify-between gap-3 text-[13px]">
                                  <span className="truncate text-app-ink">{item.label}</span>
                                  <span className="shrink-0 font-mono text-[12px] text-app-muted tabular-nums">
                                    {item.saved}/{item.total} · {item.save_rate}%
                                  </span>
                                </div>
                                <div className="relative mt-2 h-1 w-full overflow-hidden rounded-full bg-app-raised">
                                  <div
                                    className="absolute inset-y-0 left-0 rounded-full bg-neutral-300"
                                    style={{ width: `${totalPct}%` }}
                                  />
                                  {item.saved > 0 && (
                                    <div
                                      className="absolute inset-y-0 left-0 rounded-full bg-terracotta"
                                      style={{ width: `${savedPct}%` }}
                                    />
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="mt-6 receipt-rule pt-4 flex items-center justify-between text-[12px]">
                        <span className="text-app-muted tabular-nums">
                          {data.offerRules.filter((r) => r.active).length} active save rules
                        </span>
                        <button
                          type="button"
                          onClick={() => setTab("rules")}
                          className="font-medium text-terracotta transition-colors duration-150 ease-unslop hover:text-terracotta-hover"
                        >
                          Edit rules
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Recent Cancel Sessions Table */}
                  <div className="overflow-hidden rounded-[12px] border border-app-hairline bg-app-card shadow-app-card">
                    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-app-hairline px-6 py-4">
                      <div>
                        <h2 className="font-sans text-[16px] font-medium leading-6 text-app-ink">
                          Recent cancel sessions
                        </h2>
                        <p className="text-[13px] leading-5 text-app-secondary">
                          Completed and in-progress customer exit flows
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab("rules")}
                        className="inline-flex h-8 items-center rounded-[8px] border border-app-hairline-strong bg-app-card px-3 text-[13px] font-medium text-app-ink transition-colors duration-150 ease-unslop hover:bg-app-raised"
                      >
                        Edit offer rules
                      </button>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[13px]">
                        <thead>
                          <tr className="border-b border-app-hairline bg-app-page text-[12px] text-app-muted">
                            <th className="whitespace-nowrap px-6 py-3 font-medium">Customer</th>
                            <th className="whitespace-nowrap px-6 py-3 font-medium">Plan</th>
                            <th className="whitespace-nowrap px-6 py-3 font-medium">Exit reason</th>
                            <th className="whitespace-nowrap px-6 py-3 font-medium">Outcome</th>
                            <th className="whitespace-nowrap px-6 py-3 text-right font-medium">
                              Saved MRR
                            </th>
                            <th className="whitespace-nowrap px-6 py-3 font-medium">Stripe ref</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-app-hairline">
                          {data.sessions.map((s) => {
                            const meta = outcomeMeta(s.outcome);
                            return (
                              <tr
                                key={s.id}
                                className="transition-colors duration-150 ease-unslop hover:bg-app-page/70"
                              >
                                <td className="px-6 py-3.5">
                                  <div className="font-medium text-app-ink">
                                    {s.customer_email}
                                  </div>
                                  {s.reason_note && (
                                    <div className="mt-0.5 max-w-xs truncate text-[12px] text-app-muted">
                                      {s.reason_note}
                                    </div>
                                  )}
                                </td>
                                <td className="px-6 py-3.5">
                                  <div className="text-app-ink">{s.plan_name}</div>
                                  <div className="font-mono text-[12px] text-app-muted tabular-nums">
                                    {formatCurrencyCents(s.mrr_cents)}/mo
                                  </div>
                                </td>
                                <td className="px-6 py-3.5 text-app-secondary">
                                  {getExitReasonLabel(s.reason_code)}
                                </td>
                                <td className="px-6 py-3.5">
                                  <span
                                    className={`inline-flex items-center gap-2 text-[13px] ${meta.text}`}
                                  >
                                    <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                                    <span>{meta.label}</span>
                                  </span>
                                </td>
                                <td className="px-6 py-3.5 text-right font-mono font-medium text-positive tabular-nums">
                                  {s.saved_mrr_cents > 0
                                    ? formatCurrencyCents(s.saved_mrr_cents)
                                    : "—"}
                                </td>
                                <td className="px-6 py-3.5 font-mono text-[12px] text-app-muted">
                                  <span>{s.stripe_action_ref || "pending"}</span>
                                  <span className="ml-2 text-app-muted/70">
                                    ({s.stripe_action_mode})
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Compact Dunning Recovery Queue */}
                  <div className="rounded-[12px] border border-app-hairline bg-app-card p-6 shadow-app-card">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h2 className="font-sans text-[16px] font-medium leading-6 text-app-ink">
                          Dunning recovery queue
                        </h2>
                        <p className="text-[13px] leading-5 text-app-secondary">
                          Failed invoices tracked via Stripe webhooks
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab("dunning")}
                        className="text-[13px] font-medium text-terracotta transition-colors duration-150 ease-unslop hover:text-terracotta-hover"
                      >
                        Open webhook simulator
                      </button>
                    </div>

                    <div className="mt-4 divide-y divide-app-hairline border-t border-app-hairline">
                      {data.dunningCases.slice(0, 5).map((dc) => {
                        const status = dunningStatusMeta(dc.status);
                        return (
                          <div
                            key={dc.id}
                            className="flex flex-wrap items-center justify-between gap-4 py-3 text-[13px]"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-medium text-app-ink">
                                {dc.customer_email}
                              </div>
                              <div className="font-mono text-[12px] text-app-muted">
                                {dc.stripe_invoice_id} · Step {dc.current_step} of 3
                              </div>
                            </div>
                            <div className="flex items-center gap-6">
                              <span
                                className={`inline-flex items-center gap-2 text-[12px] font-medium ${status.text}`}
                              >
                                <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
                                <span>{status.label}</span>
                              </span>
                              <span className="w-16 text-right font-mono font-medium text-app-ink tabular-nums">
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

              {/* FLOW & OFFER RULES EDITOR TAB */}
              {tab === "rules" && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <h1 className="font-sans text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-app-ink">
                        Offer rules
                      </h1>
                      <p className="mt-1.5 text-[14px] leading-5 text-app-secondary">
                        Configure the retention offer shown for each exit survey reason — updates
                        persist to SQLite immediately
                      </p>
                    </div>
                    <Link
                      href="/widget"
                      className="inline-flex h-9 items-center gap-2 rounded-[8px] bg-terracotta px-4 text-[13px] font-medium text-white transition-[background-color,transform] duration-150 ease-unslop hover:bg-terracotta-hover active:scale-[0.98]"
                    >
                      <span>Preview live widget</span>
                      <ArrowUpRight size={16} strokeWidth={1.5} />
                    </Link>
                  </div>

                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    {data.offerRules.map((rule) => {
                      const draft = ruleDrafts[rule.reason_code] || rule;
                      const updateField = <K extends keyof OfferRule>(
                        key: K,
                        val: OfferRule[K]
                      ) => {
                        setRuleDrafts((prev) => ({
                          ...prev,
                          [rule.reason_code]: {
                            ...draft,
                            [key]: val,
                          },
                        }));
                      };

                      return (
                        <div
                          key={rule.id}
                          className="flex flex-col justify-between rounded-[12px] border border-app-hairline bg-app-card p-6 shadow-app-card"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-4">
                              <div className="min-w-0">
                                <h2 className="font-sans text-[16px] font-medium leading-6 text-app-ink">
                                  {draft.reason_label}
                                </h2>
                                <div className="mt-0.5 flex items-center gap-2 font-mono text-[12px] text-app-muted">
                                  <span>{draft.reason_code}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-terracotta">
                                    {offerSummaryText(draft)}
                                  </span>
                                </div>
                              </div>

                              <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 text-[13px] text-app-secondary">
                                <input
                                  type="checkbox"
                                  checked={draft.active}
                                  onChange={(e) => updateField("active", e.target.checked)}
                                  className="h-4 w-4 rounded accent-[#B84426]"
                                />
                                <span>Active</span>
                              </label>
                            </div>

                            {/* Signature 1px dashed terracotta receipt-perforation rule */}
                            <div className="mt-4 receipt-rule pt-4 space-y-4">
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div>
                                  <label className="block text-[12px] leading-4 text-app-secondary">
                                    Offer type
                                  </label>
                                  <select
                                    value={draft.offer_type}
                                    onChange={(e) =>
                                      updateField("offer_type", e.target.value as OfferType)
                                    }
                                    className="mt-1.5 h-9 w-full rounded-[8px] border border-app-hairline-strong bg-app-page px-3 text-[13px] text-app-ink focus:border-terracotta/60 focus:bg-app-card focus:outline-none"
                                  >
                                    <option value="discount">Stripe coupon discount</option>
                                    <option value="pause">Pause subscription</option>
                                    <option value="downgrade">Plan downgrade</option>
                                    <option value="feedback">Founder feedback or credit</option>
                                  </select>
                                </div>

                                {(draft.offer_type === "discount" ||
                                  draft.offer_type === "feedback") && (
                                  <div className="grid grid-cols-2 gap-3">
                                    <div>
                                      <label className="block text-[12px] leading-4 text-app-secondary">
                                        Discount %
                                      </label>
                                      <input
                                        type="number"
                                        min={0}
                                        max={95}
                                        value={draft.discount_percent}
                                        onChange={(e) =>
                                          updateField("discount_percent", Number(e.target.value))
                                        }
                                        className="mt-1.5 h-9 w-full rounded-[8px] border border-app-hairline-strong bg-app-page px-3 font-mono text-[13px] text-app-ink tabular-nums focus:border-terracotta/60 focus:bg-app-card focus:outline-none"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[12px] leading-4 text-app-secondary">
                                        Months
                                      </label>
                                      <input
                                        type="number"
                                        min={1}
                                        max={24}
                                        value={draft.duration_months || 1}
                                        onChange={(e) =>
                                          updateField("duration_months", Number(e.target.value))
                                        }
                                        className="mt-1.5 h-9 w-full rounded-[8px] border border-app-hairline-strong bg-app-page px-3 font-mono text-[13px] text-app-ink tabular-nums focus:border-terracotta/60 focus:bg-app-card focus:outline-none"
                                      />
                                    </div>
                                  </div>
                                )}

                                {draft.offer_type === "pause" && (
                                  <div>
                                    <label className="block text-[12px] leading-4 text-app-secondary">
                                      Pause months (1–6)
                                    </label>
                                    <input
                                      type="number"
                                      min={1}
                                      max={6}
                                      value={draft.pause_months || 1}
                                      onChange={(e) =>
                                        updateField("pause_months", Number(e.target.value))
                                      }
                                      className="mt-1.5 h-9 w-full rounded-[8px] border border-app-hairline-strong bg-app-page px-3 font-mono text-[13px] text-app-ink tabular-nums focus:border-terracotta/60 focus:bg-app-card focus:outline-none"
                                    />
                                  </div>
                                )}

                                {draft.offer_type === "downgrade" && (
                                  <div className="grid grid-cols-2 gap-3">
                                    <div>
                                      <label className="block text-[12px] leading-4 text-app-secondary">
                                        Plan name
                                      </label>
                                      <input
                                        type="text"
                                        value={draft.downgrade_plan_name}
                                        onChange={(e) =>
                                          updateField("downgrade_plan_name", e.target.value)
                                        }
                                        className="mt-1.5 h-9 w-full rounded-[8px] border border-app-hairline-strong bg-app-page px-3 text-[13px] text-app-ink focus:border-terracotta/60 focus:bg-app-card focus:outline-none"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[12px] leading-4 text-app-secondary">
                                        Price (cents)
                                      </label>
                                      <input
                                        type="number"
                                        min={0}
                                        value={draft.downgrade_price_cents}
                                        onChange={(e) =>
                                          updateField(
                                            "downgrade_price_cents",
                                            Number(e.target.value)
                                          )
                                        }
                                        className="mt-1.5 h-9 w-full rounded-[8px] border border-app-hairline-strong bg-app-page px-3 font-mono text-[13px] text-app-ink tabular-nums focus:border-terracotta/60 focus:bg-app-card focus:outline-none"
                                      />
                                    </div>
                                  </div>
                                )}
                              </div>

                              <div>
                                <label className="block text-[12px] leading-4 text-app-secondary">
                                  Offer headline
                                </label>
                                <input
                                  type="text"
                                  value={draft.headline}
                                  onChange={(e) => updateField("headline", e.target.value)}
                                  className="mt-1.5 h-9 w-full rounded-[8px] border border-app-hairline-strong bg-app-page px-3 text-[13px] text-app-ink focus:border-terracotta/60 focus:bg-app-card focus:outline-none"
                                />
                              </div>

                              <div>
                                <label className="block text-[12px] leading-4 text-app-secondary">
                                  Offer description
                                </label>
                                <textarea
                                  rows={2}
                                  value={draft.description}
                                  onChange={(e) => updateField("description", e.target.value)}
                                  className="mt-1.5 w-full rounded-[8px] border border-app-hairline-strong bg-app-page px-3 py-2 text-[13px] leading-5 text-app-ink focus:border-terracotta/60 focus:bg-app-card focus:outline-none"
                                />
                              </div>
                            </div>
                          </div>

                          <div className="mt-4 flex items-end justify-between gap-3">
                            <div className="flex-1">
                              <label className="block text-[12px] leading-4 text-app-secondary">
                                Button label
                              </label>
                              <input
                                type="text"
                                value={draft.cta_label}
                                onChange={(e) => updateField("cta_label", e.target.value)}
                                className="mt-1.5 h-9 w-full rounded-[8px] border border-app-hairline-strong bg-app-page px-3 text-[13px] text-app-ink focus:border-terracotta/60 focus:bg-app-card focus:outline-none"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={savingRuleId === rule.reason_code}
                              onClick={() => void handleSaveOfferRule(rule.reason_code)}
                              className="inline-flex h-9 shrink-0 items-center rounded-[8px] bg-app-ink px-4 text-[13px] font-medium text-white transition-[background-color,transform] duration-150 ease-unslop hover:bg-app-ink/90 active:scale-[0.98] disabled:opacity-60"
                            >
                              {savingRuleId === rule.reason_code ? "Saving" : "Save rule"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* DUNNING & WEBHOOK SIMULATOR TAB */}
              {tab === "dunning" && (
                <div className="space-y-6">
                  <div>
                    <h1 className="font-sans text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-app-ink">
                      Dunning and webhooks
                    </h1>
                    <p className="mt-1.5 text-[14px] leading-5 text-app-secondary">
                      Test HMAC-signed Stripe webhook delivery, replay idempotency, and your 3-step
                      recovery sequence
                    </p>
                  </div>

                  {/* Live Stripe Webhook Simulator */}
                  <div className="rounded-[12px] border border-app-hairline bg-app-card p-6 shadow-app-card">
                    <div>
                      <h2 className="font-sans text-[16px] font-medium leading-6 text-app-ink">
                        Stripe webhook simulator
                      </h2>
                      <p className="mt-0.5 text-[13px] leading-5 text-app-secondary">
                        Fires real{" "}
                        <code className="font-mono text-[12px] text-app-ink">
                          stripe-signature
                        </code>{" "}
                        HMAC-SHA256 signed payloads through the webhook pipeline
                      </p>
                    </div>

                    <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div>
                        <label className="block text-[12px] leading-4 text-app-secondary">
                          Customer email
                        </label>
                        <input
                          type="email"
                          value={simEmail}
                          onChange={(e) => setSimEmail(e.target.value)}
                          className="mt-1.5 h-9 w-full rounded-[8px] border border-app-hairline-strong bg-app-page px-3 text-[13px] text-app-ink focus:border-terracotta/60 focus:bg-app-card focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] leading-4 text-app-secondary">
                          Stripe invoice ID
                        </label>
                        <input
                          type="text"
                          value={simInvoiceId}
                          onChange={(e) => setSimInvoiceId(e.target.value)}
                          className="mt-1.5 h-9 w-full rounded-[8px] border border-app-hairline-strong bg-app-page px-3 font-mono text-[13px] text-app-ink focus:border-terracotta/60 focus:bg-app-card focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] leading-4 text-app-secondary">
                          Invoice amount (USD)
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={simAmountDollars}
                          onChange={(e) => setSimAmountDollars(e.target.value)}
                          className="mt-1.5 h-9 w-full rounded-[8px] border border-app-hairline-strong bg-app-page px-3 font-mono text-[13px] text-app-ink tabular-nums focus:border-terracotta/60 focus:bg-app-card focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={simBusy}
                        onClick={() => void handleSimulateWebhook("invoice.payment_failed", false)}
                        className="inline-flex h-9 items-center rounded-[8px] bg-terracotta px-4 text-[13px] font-medium text-white transition-[background-color,transform] duration-150 ease-unslop hover:bg-terracotta-hover active:scale-[0.98] disabled:opacity-60"
                      >
                        Fire payment_failed
                      </button>
                      <button
                        type="button"
                        disabled={simBusy || !lastSimEventId}
                        onClick={() => void handleSimulateWebhook("invoice.payment_failed", true)}
                        className="inline-flex h-9 items-center rounded-[8px] border border-app-hairline-strong bg-app-card px-4 text-[13px] font-medium text-app-ink transition-[background-color,transform] duration-150 ease-unslop hover:bg-app-raised active:scale-[0.98] disabled:opacity-45"
                      >
                        Replay event ID
                      </button>
                      <button
                        type="button"
                        disabled={simBusy}
                        onClick={() => void handleSimulateWebhook("invoice.paid", false)}
                        className="inline-flex h-9 items-center rounded-[8px] border border-app-hairline-strong bg-app-card px-4 text-[13px] font-medium text-app-ink transition-[background-color,transform] duration-150 ease-unslop hover:bg-app-raised active:scale-[0.98] disabled:opacity-60"
                      >
                        Fire invoice.paid
                      </button>
                      <button
                        type="button"
                        disabled={simBusy}
                        onClick={() =>
                          void handleSimulateWebhook("customer.subscription.deleted", false)
                        }
                        className="inline-flex h-9 items-center rounded-[8px] border border-app-hairline-strong bg-app-card px-4 text-[13px] text-app-secondary transition-[background-color,color,transform] duration-150 ease-unslop hover:bg-app-raised hover:text-app-ink active:scale-[0.98] disabled:opacity-60"
                      >
                        Fire subscription.deleted
                      </button>
                    </div>

                    {simOutput && (
                      <pre className="mt-4 max-h-56 overflow-auto rounded-[8px] bg-app-ink p-4 font-mono text-[12px] leading-5 text-neutral-100">
                        {simOutput}
                      </pre>
                    )}
                  </div>

                  {/* 3-Step Dunning Email Sequence Editor */}
                  <div>
                    <h2 className="font-sans text-[16px] font-medium leading-6 text-app-ink">
                      3-step recovery sequence
                    </h2>
                    <p className="mt-0.5 text-[13px] leading-5 text-app-secondary">
                      Template variables:{" "}
                      <code className="font-mono text-[12px]">{"{{customer_email}}"}</code>,{" "}
                      <code className="font-mono text-[12px]">{"{{amount}}"}</code>,{" "}
                      <code className="font-mono text-[12px]">{"{{invoice_id}}"}</code>,{" "}
                      <code className="font-mono text-[12px]">{"{{update_payment_url}}"}</code>,{" "}
                      <code className="font-mono text-[12px]">{"{{company_name}}"}</code>
                    </p>

                    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
                      {data.dunningRules.map((dr) => {
                        const draft = dunningDrafts[dr.step_number] || dr;
                        const updateStep = <K extends keyof DunningRule>(
                          k: K,
                          v: DunningRule[K]
                        ) => {
                          setDunningDrafts((prev) => ({
                            ...prev,
                            [dr.step_number]: { ...draft, [k]: v },
                          }));
                        };
                        return (
                          <div
                            key={dr.id}
                            className="space-y-4 rounded-[12px] border border-app-hairline bg-app-card p-5 shadow-app-card"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-[12px] font-medium text-app-ink tabular-nums">
                                Step {dr.step_number} · Day {draft.delay_days}
                              </span>
                              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-app-secondary">
                                <input
                                  type="checkbox"
                                  checked={draft.active}
                                  onChange={(e) => updateStep("active", e.target.checked)}
                                  className="h-3.5 w-3.5 rounded accent-[#B84426]"
                                />
                                <span>Active</span>
                              </label>
                            </div>

                            <div>
                              <label className="block text-[12px] leading-4 text-app-secondary">
                                Delay (days)
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={30}
                                value={draft.delay_days}
                                onChange={(e) => updateStep("delay_days", Number(e.target.value))}
                                className="mt-1.5 h-9 w-24 rounded-[8px] border border-app-hairline-strong bg-app-page px-3 font-mono text-[13px] text-app-ink tabular-nums focus:border-terracotta/60 focus:bg-app-card focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="block text-[12px] leading-4 text-app-secondary">
                                Email subject
                              </label>
                              <input
                                type="text"
                                value={draft.subject}
                                onChange={(e) => updateStep("subject", e.target.value)}
                                className="mt-1.5 h-9 w-full rounded-[8px] border border-app-hairline-strong bg-app-page px-3 text-[13px] text-app-ink focus:border-terracotta/60 focus:bg-app-card focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="block text-[12px] leading-4 text-app-secondary">
                                Body template
                              </label>
                              <textarea
                                rows={5}
                                value={draft.body_template}
                                onChange={(e) => updateStep("body_template", e.target.value)}
                                className="mt-1.5 w-full rounded-[8px] border border-app-hairline-strong bg-app-page px-3 py-2 font-mono text-[12px] leading-5 text-app-ink focus:border-terracotta/60 focus:bg-app-card focus:outline-none"
                              />
                            </div>

                            <button
                              type="button"
                              disabled={savingStep === dr.step_number}
                              onClick={() => void handleSaveDunningRule(dr.step_number)}
                              className="inline-flex h-9 w-full items-center justify-center rounded-[8px] bg-app-ink text-[13px] font-medium text-white transition-[background-color,transform] duration-150 ease-unslop hover:bg-app-ink/90 active:scale-[0.98] disabled:opacity-60"
                            >
                              {savingStep === dr.step_number
                                ? "Saving"
                                : `Save step ${dr.step_number}`}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Dunning Cases + Outbox Preview */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <div className="rounded-[12px] border border-app-hairline bg-app-card p-6 shadow-app-card">
                      <h2 className="font-sans text-[16px] font-medium leading-6 text-app-ink">
                        Dunning cases
                      </h2>
                      <div className="mt-4 space-y-3">
                        {data.dunningCases.map((dc) => {
                          const status = dunningStatusMeta(dc.status);
                          return (
                            <div
                              key={dc.id}
                              className="rounded-[8px] border border-app-hairline bg-app-page p-4 text-[13px]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="truncate font-medium text-app-ink">
                                    {dc.customer_email}
                                  </div>
                                  <div className="mt-0.5 font-mono text-[12px] text-app-muted tabular-nums">
                                    {dc.stripe_invoice_id} ·{" "}
                                    {formatCurrencyCents(dc.amount_cents)} · {dc.failure_reason}
                                  </div>
                                </div>
                                <span
                                  className={`inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium ${status.text}`}
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
                                  <span>
                                    {status.label} ({dc.current_step}/3)
                                  </span>
                                </span>
                              </div>
                              {dc.status === "open" && dc.current_step < 3 && (
                                <div className="mt-3 flex justify-end">
                                  <button
                                    type="button"
                                    onClick={() => void handleAdvanceCase(dc.id)}
                                    className="inline-flex h-8 items-center rounded-[6px] border border-terracotta/40 bg-terracotta-soft px-3 text-[12px] font-medium text-terracotta transition-colors duration-150 ease-unslop hover:bg-terracotta hover:text-white"
                                  >
                                    Send step {dc.current_step + 1} reminder
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="rounded-[12px] border border-app-hairline bg-app-card p-6 shadow-app-card">
                      <div className="flex items-center justify-between">
                        <h2 className="font-sans text-[16px] font-medium leading-6 text-app-ink">
                          Local email outbox
                        </h2>
                        <span className="font-mono text-[12px] text-app-muted tabular-nums">
                          {data.emailOutbox.length} sent
                        </span>
                      </div>
                      <div className="mt-4 max-h-[420px] space-y-3 overflow-y-auto pr-1">
                        {data.emailOutbox.map((mail) => (
                          <div
                            key={mail.id}
                            className="rounded-[8px] border border-app-hairline bg-app-page p-4 text-[13px]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-app-ink">{mail.subject}</span>
                              <span className="shrink-0 font-mono text-[12px] text-app-muted">
                                Step {mail.step_number}
                              </span>
                            </div>
                            <div className="mt-1 font-mono text-[12px] text-app-muted">
                              To: {mail.to_email} · {mail.provider}
                            </div>
                            <pre className="mt-2.5 whitespace-pre-wrap rounded-[6px] border border-app-hairline bg-app-card p-3 font-sans text-[12px] leading-5 text-app-secondary">
                              {mail.body}
                            </pre>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* INSTALL & API KEYS TAB */}
              {tab === "install" && (
                <div className="space-y-6">
                  <div>
                    <h1 className="font-sans text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-app-ink">
                      Install and API keys
                    </h1>
                    <p className="mt-1.5 text-[14px] leading-5 text-app-secondary">
                      Drop the cancel modal into your billing page and point Stripe webhooks to
                      your endpoint
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <div className="rounded-[12px] border border-app-hairline bg-app-card p-6 shadow-app-card">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-[12px] text-app-muted">Option 1 · Vanilla script</div>
                          <h2 className="mt-1 font-sans text-[16px] font-medium text-app-ink">
                            Drop-in script snippet
                          </h2>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy("script", scriptSnippet)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-app-hairline-strong bg-app-card px-3 text-[12px] font-medium text-app-ink transition-colors duration-150 ease-unslop hover:bg-app-raised"
                        >
                          {copiedId === "script" ? (
                            <>
                              <Check size={14} strokeWidth={1.5} className="text-positive" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy size={14} strokeWidth={1.5} className="text-app-muted" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="mt-4 overflow-x-auto rounded-[8px] bg-app-ink p-4 font-mono text-[12px] leading-5 text-neutral-100">
                        {scriptSnippet}
                      </pre>
                    </div>

                    <div className="rounded-[12px] border border-app-hairline bg-app-card p-6 shadow-app-card">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-[12px] text-app-muted">Option 2 · React or Next.js</div>
                          <h2 className="mt-1 font-sans text-[16px] font-medium text-app-ink">
                            usePotstickersCancelFlow hook
                          </h2>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy("react", reactHookSnippet)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-app-hairline-strong bg-app-card px-3 text-[12px] font-medium text-app-ink transition-colors duration-150 ease-unslop hover:bg-app-raised"
                        >
                          {copiedId === "react" ? (
                            <>
                              <Check size={14} strokeWidth={1.5} className="text-positive" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy size={14} strokeWidth={1.5} className="text-app-muted" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="mt-4 overflow-x-auto rounded-[8px] bg-app-ink p-4 font-mono text-[12px] leading-5 text-neutral-100">
                        {reactHookSnippet}
                      </pre>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <div className="space-y-4 rounded-[12px] border border-app-hairline bg-app-card p-6 shadow-app-card">
                      <h2 className="font-sans text-[16px] font-medium text-app-ink">
                        API keys and rotation
                      </h2>
                      <div className="space-y-3 text-[13px]">
                        <div className="rounded-[8px] border border-app-hairline bg-app-page p-4">
                          <div className="text-[12px] text-app-muted">
                            Publishable widget key (client-safe)
                          </div>
                          <div className="mt-1.5 flex items-center justify-between gap-2">
                            <code className="font-mono text-[13px] text-app-ink">
                              {data.project.publicKey}
                            </code>
                            <button
                              type="button"
                              onClick={() => handleCopy("pk", data.project.publicKey)}
                              className="text-[12px] font-medium text-terracotta hover:text-terracotta-hover"
                            >
                              {copiedId === "pk" ? "Copied" : "Copy"}
                            </button>
                          </div>
                        </div>

                        <div className="rounded-[8px] border border-app-hairline bg-app-page p-4">
                          <div className="text-[12px] text-app-muted">
                            Secret management key (SHA-256 hashed at rest)
                          </div>
                          <div className="mt-1.5 font-mono text-[13px] text-app-ink">
                            {data.project.apiKeyPrefix}
                          </div>
                        </div>
                      </div>

                      {rotatedSecret && (
                        <div className="rounded-[8px] border border-positive/25 bg-positive-soft p-4 text-[13px]">
                          <div className="font-medium text-positive">
                            New secret key (shown once)
                          </div>
                          <div className="mt-1.5 flex items-center justify-between gap-2">
                            <code className="break-all font-mono text-[12px] text-app-ink">
                              {rotatedSecret}
                            </code>
                            <button
                              type="button"
                              onClick={() => handleCopy("sk", rotatedSecret)}
                              className="shrink-0 text-[12px] font-medium text-positive hover:underline"
                            >
                              {copiedId === "sk" ? "Copied" : "Copy"}
                            </button>
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={rotatingKeys}
                        onClick={() => void handleRotateKeys()}
                        className="inline-flex h-9 items-center rounded-[8px] border border-terracotta/40 bg-terracotta-soft px-4 text-[13px] font-medium text-terracotta transition-colors duration-150 ease-unslop hover:bg-terracotta hover:text-white disabled:opacity-60"
                      >
                        {rotatingKeys ? "Rotating" : "Rotate API keys"}
                      </button>
                    </div>

                    <div className="space-y-4 rounded-[12px] border border-app-hairline bg-app-card p-6 shadow-app-card">
                      <h2 className="font-sans text-[16px] font-medium text-app-ink">
                        Stripe webhook endpoint
                      </h2>
                      <p className="text-[13px] leading-5 text-app-secondary">
                        Configure your Stripe webhook destination to the URL below and set{" "}
                        <code className="font-mono text-[12px] text-app-ink">
                          STRIPE_WEBHOOK_SECRET
                        </code>{" "}
                        in your environment. Every payload is verified with HMAC-SHA256 and
                        deduplicated by Stripe event ID.
                      </p>
                      <div className="rounded-[8px] border border-app-hairline bg-app-page px-4 py-3 font-mono text-[13px] text-app-ink">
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
