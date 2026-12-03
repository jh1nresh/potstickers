"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import { PotstickersLogo } from "@/components/Logo";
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

function outcomePill(outcome: CancelSession["outcome"]) {
  switch (outcome) {
    case "saved_discount":
      return { label: "Saved · Discount", cls: "bg-sage-soft text-sage border-sage/25" };
    case "saved_pause":
      return { label: "Saved · Pause", cls: "bg-sage-soft text-sage border-sage/25" };
    case "saved_downgrade":
      return { label: "Saved · Downgrade", cls: "bg-amber-soft text-amber border-amber/25" };
    case "saved_feedback":
      return { label: "Saved · Feedback", cls: "bg-sage-soft text-sage border-sage/25" };
    case "canceled":
      return { label: "Canceled", cls: "bg-paper-warm text-ink-muted border-border" };
    default:
      return { label: "Started", cls: "bg-paper text-ink-subtle border-border" };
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
        // Attempt zero-config local session bootstrap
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
      showToast(`Saved retention rule for "${draft.reason_label}"`);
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
      showToast(`Updated Dunning Step ${stepNumber} (Day ${draft.delay_days})`);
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
            ? `Idempotent replay blocked (${json.result.eventId}) — 0 duplicate emails!`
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
      <div className="flex min-h-screen items-center justify-center bg-paper p-6">
        <form
          onSubmit={handleAdminLogin}
          className="w-full max-w-md rounded-2xl border border-border bg-white p-7 shadow-modal space-y-4"
        >
          <PotstickersLogo />
          <h1 className="font-serif text-2xl font-semibold text-ink">
            Founder Dashboard Authentication
          </h1>
          <p className="text-sm text-ink-muted">
            This instance has <code className="font-mono text-xs">POTSTICKERS_ADMIN_TOKEN</code> enabled. Enter your admin token or secret API key to sign in.
          </p>
          {authError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {authError}
            </div>
          )}
          <input
            type="password"
            value={adminTokenInput}
            onChange={(e) => setAdminTokenInput(e.target.value)}
            placeholder="sk_live_... or admin token"
            className="w-full rounded-xl border border-border bg-paper px-3.5 py-2.5 text-sm focus:border-terracotta focus:bg-white focus:outline-none"
            required
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-terracotta py-2.5 text-sm font-semibold text-white hover:bg-terracotta-dark"
          >
            Sign in to Dashboard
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
  Cancel Subscription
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

  const maxReasonCount = Math.max(
    1,
    ...(data?.metrics.reasonBreakdown.map((r) => r.total) ?? [1])
  );

  return (
    <div className="min-h-screen bg-paper text-ink">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-paper/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
          <div className="flex items-center gap-4">
            <Link href="/">
              <PotstickersLogo />
            </Link>
            <span className="hidden h-5 w-px bg-border sm:inline-block" />
            <div className="hidden sm:flex items-center gap-2 text-xs">
              <span className="font-semibold text-ink">
                {data?.project.name || "Acme Cloud"}
              </span>
              <span className="rounded-full border border-border bg-white px-2.5 py-0.5 font-mono text-[11px] text-ink-muted">
                Stripe: {data?.runtime.stripeMode || "simulated"}
              </span>
              <span className="rounded-full border border-border bg-white px-2.5 py-0.5 font-mono text-[11px] text-ink-muted">
                DB: {data?.runtime.database.dialect || "sqlite"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/widget"
              className="rounded-lg border border-border bg-white px-3.5 py-2 text-xs font-semibold text-ink transition hover:border-ink/40"
            >
              Test Cancel Widget ↗
            </Link>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="rounded-lg bg-ink px-3.5 py-2 text-xs font-semibold text-paper transition hover:bg-ink/90"
            >
              Refresh
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-5 sm:px-8">
          {(
            [
              { id: "overview", label: "Overview & Analytics" },
              { id: "rules", label: "Flow & Offer Rules" },
              { id: "dunning", label: "Dunning & Webhook Simulator" },
              { id: "install", label: "Install & API Keys" },
            ] as Array<{ id: DashboardTab; label: string }>
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
                  active
                    ? "border-terracotta text-terracotta-dark"
                    : "border-transparent text-ink-muted hover:text-ink"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-ink/15 bg-ink px-4 py-3 text-xs font-semibold text-paper shadow-modal">
          {toast}
        </div>
      )}

      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        {loading && !data ? (
          <div className="rounded-2xl border border-border bg-white p-10 text-center text-sm text-ink-muted">
            Loading retention telemetry...
          </div>
        ) : data ? (
          <>
            {/* OVERVIEW TAB */}
            {tab === "overview" && (
              <div className="space-y-7">
                {/* KPI Cards */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-2xl border border-border bg-white p-5 shadow-card">
                    <div className="text-xs font-medium text-ink-muted">Saved MRR</div>
                    <div className="mt-2 font-mono text-3xl font-bold text-sage tabular-nums">
                      {formatCurrencyCents(data.metrics.savedMrrCents)}
                    </div>
                    <div className="mt-1.5 text-xs text-ink-subtle">
                      {data.metrics.savedSessionsCount} of {data.metrics.totalCompletedSessions} cancel attempts saved
                    </div>
                  </div>

                  <div className="rounded-2xl border border-border bg-white p-5 shadow-card">
                    <div className="text-xs font-medium text-ink-muted">Cancel Save Rate</div>
                    <div className="mt-2 font-mono text-3xl font-bold text-ink tabular-nums">
                      {data.metrics.saveRatePercent}%
                    </div>
                    <div className="mt-1.5 text-xs text-ink-subtle">
                      Across {data.offerRules.filter((r) => r.active).length} active retention rules
                    </div>
                  </div>

                  <div className="rounded-2xl border border-border bg-white p-5 shadow-card">
                    <div className="text-xs font-medium text-ink-muted">
                      Recovered Failed Payments
                    </div>
                    <div className="mt-2 font-mono text-3xl font-bold text-terracotta-dark tabular-nums">
                      {formatCurrencyCents(data.metrics.recoveredDunningCents)}
                    </div>
                    <div className="mt-1.5 text-xs text-ink-subtle">
                      {data.metrics.recoveredDunningCount} Stripe invoices recovered
                    </div>
                  </div>

                  <div className="rounded-2xl border border-border bg-white p-5 shadow-card">
                    <div className="text-xs font-medium text-ink-muted">
                      Open Dunning &amp; Outbox
                    </div>
                    <div className="mt-2 font-mono text-3xl font-bold text-ink tabular-nums">
                      {formatCurrencyCents(data.metrics.atRiskDunningCents)}
                    </div>
                    <div className="mt-1.5 text-xs text-ink-subtle">
                      {data.metrics.openDunningCount} open cases · {data.metrics.emailsSentCount} emails dispatched
                    </div>
                  </div>
                </div>

                {/* Cancel Reasons Breakdown + Dunning Summary */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="lg:col-span-7 rounded-2xl border border-border bg-white p-6 shadow-card">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="font-serif text-xl font-semibold text-ink">
                          Cancel Reasons Breakdown
                        </h2>
                        <p className="text-xs text-ink-muted">
                          Saved vs. churned sessions by exit survey reason
                        </p>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] font-medium text-ink-muted">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-sm bg-sage" /> Saved
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-sm bg-ink/75" /> Canceled
                        </span>
                      </div>
                    </div>

                    <div className="mt-5 space-y-3.5">
                      {data.metrics.reasonBreakdown.map((item) => {
                        const savedWidth = (item.saved / maxReasonCount) * 100;
                        const canceledWidth = (item.canceled / maxReasonCount) * 100;
                        return (
                          <div key={item.reason_code}>
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-ink">{item.label}</span>
                              <span className="font-mono text-ink-muted tabular-nums">
                                {item.saved}/{item.total} saved ({item.save_rate}%)
                              </span>
                            </div>
                            <div className="mt-1.5 flex h-3 w-full overflow-hidden rounded-full bg-paper-warm">
                              {item.saved > 0 && (
                                <div
                                  className="h-full bg-sage transition-all"
                                  style={{ width: `${savedWidth}%` }}
                                />
                              )}
                              {item.canceled > 0 && (
                                <div
                                  className="h-full bg-ink/75 transition-all"
                                  style={{ width: `${canceledWidth}%` }}
                                />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Recent Dunning Events Card */}
                  <div className="lg:col-span-5 rounded-2xl border border-border bg-white p-6 shadow-card flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between">
                        <div>
                          <h2 className="font-serif text-xl font-semibold text-ink">
                            Dunning Recovery Queue
                          </h2>
                          <p className="text-xs text-ink-muted">
                            Failed invoices tracked via Stripe webhooks
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setTab("dunning")}
                          className="text-xs font-semibold text-terracotta hover:text-terracotta-dark"
                        >
                          Simulate →
                        </button>
                      </div>

                      <div className="mt-4 space-y-2.5">
                        {data.dunningCases.slice(0, 5).map((dc) => (
                          <div
                            key={dc.id}
                            className="flex items-center justify-between rounded-xl border border-border bg-paper/60 px-3.5 py-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-ink">
                                {dc.customer_email}
                              </div>
                              <div className="font-mono text-[11px] text-ink-subtle">
                                {dc.stripe_invoice_id} · Step {dc.current_step}/3
                              </div>
                            </div>
                            <div className="text-right shrink-0 ml-3">
                              <div className="font-mono font-semibold text-ink tabular-nums">
                                {formatCurrencyCents(dc.amount_cents, dc.currency)}
                              </div>
                              <span
                                className={`inline-block mt-0.5 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                                  dc.status === "recovered"
                                    ? "bg-sage-soft text-sage"
                                    : dc.status === "open"
                                      ? "bg-amber-soft text-amber"
                                      : "bg-paper-warm text-ink-muted"
                                }`}
                              >
                                {dc.status}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-4 rounded-xl border border-border bg-paper-warm/60 px-3.5 py-2.5 text-[11px] text-ink-muted">
                      Mail adapter:{" "}
                      <span className="font-mono font-semibold text-ink">
                        {data.runtime.mailProvider}
                      </span>{" "}
                      · Edition:{" "}
                      <span className="font-mono font-semibold text-ink">
                        {data.runtime.enterprise.edition}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Recent Cancel Sessions Table */}
                <div className="overflow-hidden rounded-2xl border border-border bg-white shadow-card">
                  <div className="flex items-center justify-between border-b border-border px-6 py-4">
                    <div>
                      <h2 className="font-serif text-xl font-semibold text-ink">
                        Recent Cancel Sessions
                      </h2>
                      <p className="text-xs text-ink-muted">
                        Real-time feed of every customer entering your drop-in cancel flow
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab("rules")}
                      className="rounded-lg border border-border bg-paper px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink/40"
                    >
                      Edit Offer Rules
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-border bg-paper-warm/50 text-[11px] uppercase tracking-wider text-ink-muted">
                          <th className="px-5 py-3 font-semibold">Customer</th>
                          <th className="px-5 py-3 font-semibold">Plan / MRR</th>
                          <th className="px-5 py-3 font-semibold">Exit Reason</th>
                          <th className="px-5 py-3 font-semibold">Outcome</th>
                          <th className="px-5 py-3 font-semibold text-right">Saved MRR</th>
                          <th className="px-5 py-3 font-semibold">Stripe Ref</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {data.sessions.map((s) => {
                          const pill = outcomePill(s.outcome);
                          return (
                            <tr key={s.id} className="hover:bg-paper/50">
                              <td className="px-5 py-3">
                                <div className="font-semibold text-ink">{s.customer_email}</div>
                                {s.reason_note && (
                                  <div className="max-w-xs truncate text-[11px] text-ink-subtle">
                                    &ldquo;{s.reason_note}&rdquo;
                                  </div>
                                )}
                              </td>
                              <td className="px-5 py-3">
                                <div className="font-medium text-ink">{s.plan_name}</div>
                                <div className="font-mono text-[11px] text-ink-subtle tabular-nums">
                                  {formatCurrencyCents(s.mrr_cents)}/mo
                                </div>
                              </td>
                              <td className="px-5 py-3 text-ink-muted">
                                {getExitReasonLabel(s.reason_code)}
                              </td>
                              <td className="px-5 py-3">
                                <span
                                  className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${pill.cls}`}
                                >
                                  {pill.label}
                                </span>
                              </td>
                              <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-sage">
                                {s.saved_mrr_cents > 0
                                  ? formatCurrencyCents(s.saved_mrr_cents)
                                  : "—"}
                              </td>
                              <td className="px-5 py-3 font-mono text-[11px] text-ink-subtle">
                                <span className="uppercase text-[10px] mr-1.5 rounded bg-paper-warm px-1.5 py-0.5 text-ink-muted">
                                  {s.stripe_action_mode}
                                </span>
                                {s.stripe_action_ref || "pending"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* FLOW & OFFER RULES EDITOR TAB */}
            {tab === "rules" && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h2 className="font-serif text-2xl font-semibold text-ink">
                      Flow &amp; Retention Offer Rules
                    </h2>
                    <p className="mt-1 text-sm text-ink-muted">
                      Customize the exact offer shown for each exit survey reason. Changes persist to SQLite and go live in <code className="font-mono text-xs">/widget</code> immediately.
                    </p>
                  </div>
                  <Link
                    href="/widget"
                    className="rounded-xl bg-terracotta px-4 py-2 text-xs font-semibold text-white hover:bg-terracotta-dark"
                  >
                    Preview Live Widget →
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
                        className="rounded-2xl border border-border bg-white p-5 shadow-card space-y-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <span className="font-mono text-[11px] uppercase tracking-wider text-terracotta font-semibold">
                              {draft.reason_code}
                            </span>
                            <h3 className="font-serif text-lg font-semibold text-ink">
                              {draft.reason_label}
                            </h3>
                          </div>
                          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink-muted">
                            <input
                              type="checkbox"
                              checked={draft.active}
                              onChange={(e) => updateField("active", e.target.checked)}
                              className="h-4 w-4 accent-[#C84B31]"
                            />
                            Active
                          </label>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                              Offer Type
                            </label>
                            <select
                              value={draft.offer_type}
                              onChange={(e) =>
                                updateField("offer_type", e.target.value as OfferType)
                              }
                              className="mt-1 w-full rounded-xl border border-border bg-paper px-3 py-2 text-xs font-medium text-ink focus:border-terracotta focus:bg-white focus:outline-none"
                            >
                              <option value="discount">Stripe Coupon Discount</option>
                              <option value="pause">Pause Subscription</option>
                              <option value="downgrade">Plan Downgrade</option>
                              <option value="feedback">Founder Feedback / Credit</option>
                            </select>
                          </div>

                          {(draft.offer_type === "discount" ||
                            draft.offer_type === "feedback") && (
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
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
                                  className="mt-1 w-full rounded-xl border border-border bg-paper px-2.5 py-2 font-mono text-xs text-ink focus:border-terracotta focus:bg-white focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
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
                                  className="mt-1 w-full rounded-xl border border-border bg-paper px-2.5 py-2 font-mono text-xs text-ink focus:border-terracotta focus:bg-white focus:outline-none"
                                />
                              </div>
                            </div>
                          )}

                          {draft.offer_type === "pause" && (
                            <div>
                              <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                                Pause Months (1-6)
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={6}
                                value={draft.pause_months || 1}
                                onChange={(e) =>
                                  updateField("pause_months", Number(e.target.value))
                                }
                                className="mt-1 w-full rounded-xl border border-border bg-paper px-3 py-2 font-mono text-xs text-ink focus:border-terracotta focus:bg-white focus:outline-none"
                              />
                            </div>
                          )}

                          {draft.offer_type === "downgrade" && (
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                                  Plan Name
                                </label>
                                <input
                                  type="text"
                                  value={draft.downgrade_plan_name}
                                  onChange={(e) =>
                                    updateField("downgrade_plan_name", e.target.value)
                                  }
                                  className="mt-1 w-full rounded-xl border border-border bg-paper px-2.5 py-2 text-xs text-ink focus:border-terracotta focus:bg-white focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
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
                                  className="mt-1 w-full rounded-xl border border-border bg-paper px-2.5 py-2 font-mono text-xs text-ink focus:border-terracotta focus:bg-white focus:outline-none"
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                            Offer Headline
                          </label>
                          <input
                            type="text"
                            value={draft.headline}
                            onChange={(e) => updateField("headline", e.target.value)}
                            className="mt-1 w-full rounded-xl border border-border bg-paper px-3 py-2 text-xs font-medium text-ink focus:border-terracotta focus:bg-white focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                            Offer Copy
                          </label>
                          <textarea
                            rows={2}
                            value={draft.description}
                            onChange={(e) => updateField("description", e.target.value)}
                            className="mt-1 w-full rounded-xl border border-border bg-paper px-3 py-2 text-xs text-ink focus:border-terracotta focus:bg-white focus:outline-none"
                          />
                        </div>

                        <div className="flex items-end justify-between gap-3">
                          <div className="flex-1">
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                              Primary Button CTA
                            </label>
                            <input
                              type="text"
                              value={draft.cta_label}
                              onChange={(e) => updateField("cta_label", e.target.value)}
                              className="mt-1 w-full rounded-xl border border-border bg-paper px-3 py-2 text-xs text-ink focus:border-terracotta focus:bg-white focus:outline-none"
                            />
                          </div>
                          <button
                            type="button"
                            disabled={savingRuleId === rule.reason_code}
                            onClick={() => void handleSaveOfferRule(rule.reason_code)}
                            className="rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-paper transition hover:bg-ink/90 disabled:opacity-60"
                          >
                            {savingRuleId === rule.reason_code ? "Saving..." : "Save Rule"}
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
              <div className="space-y-7">
                {/* Live Stripe Webhook Simulator */}
                <div className="rounded-2xl border border-border bg-white p-6 shadow-card">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-terracotta">
                        Built-In Stripe Webhook Simulator
                      </span>
                      <h2 className="mt-1 font-serif text-2xl font-semibold text-ink">
                        Test HMAC-signed dunning &amp; replay idempotency live
                      </h2>
                      <p className="mt-1 text-xs text-ink-muted">
                        Fires real <code className="font-mono">stripe-signature</code> HMAC-SHA256 signed payloads through the exact webhook pipeline — no live Stripe account required.
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        Customer Email
                      </label>
                      <input
                        type="email"
                        value={simEmail}
                        onChange={(e) => setSimEmail(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-border bg-paper px-3 py-2 text-xs text-ink focus:border-terracotta focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        Stripe Invoice ID
                      </label>
                      <input
                        type="text"
                        value={simInvoiceId}
                        onChange={(e) => setSimInvoiceId(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-border bg-paper px-3 py-2 font-mono text-xs text-ink focus:border-terracotta focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        Invoice Amount (USD)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={simAmountDollars}
                        onChange={(e) => setSimAmountDollars(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-border bg-paper px-3 py-2 font-mono text-xs text-ink focus:border-terracotta focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={simBusy}
                      onClick={() => void handleSimulateWebhook("invoice.payment_failed", false)}
                      className="rounded-xl bg-terracotta px-4 py-2 text-xs font-semibold text-white hover:bg-terracotta-dark disabled:opacity-60"
                    >
                      1. Fire invoice.payment_failed
                    </button>
                    <button
                      type="button"
                      disabled={simBusy || !lastSimEventId}
                      onClick={() => void handleSimulateWebhook("invoice.payment_failed", true)}
                      className="rounded-xl border border-border bg-paper px-4 py-2 text-xs font-semibold text-ink hover:border-ink/40 disabled:opacity-45"
                    >
                      2. Replay Same Event ID (Test Idempotency)
                    </button>
                    <button
                      type="button"
                      disabled={simBusy}
                      onClick={() => void handleSimulateWebhook("invoice.paid", false)}
                      className="rounded-xl bg-sage px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
                    >
                      3. Fire invoice.paid (Recover)
                    </button>
                    <button
                      type="button"
                      disabled={simBusy}
                      onClick={() =>
                        void handleSimulateWebhook("customer.subscription.deleted", false)
                      }
                      className="rounded-xl border border-border bg-white px-4 py-2 text-xs font-semibold text-ink-muted hover:border-ink/40 hover:text-ink disabled:opacity-60"
                    >
                      Fire subscription.deleted
                    </button>
                  </div>

                  {simOutput && (
                    <pre className="mt-4 max-h-56 overflow-auto rounded-xl bg-ink p-4 font-mono text-[11px] leading-relaxed text-paper">
                      {simOutput}
                    </pre>
                  )}
                </div>

                {/* 3-Step Dunning Email Sequence Editor */}
                <div>
                  <h3 className="font-serif text-xl font-semibold text-ink">
                    3-Step Dunning Email Sequence (Day 0 / Day 3 / Day 7)
                  </h3>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Supports template variables:{" "}
                    <code className="font-mono">{"{{customer_email}}"}</code>,{" "}
                    <code className="font-mono">{"{{amount}}"}</code>,{" "}
                    <code className="font-mono">{"{{invoice_id}}"}</code>,{" "}
                    <code className="font-mono">{"{{update_payment_url}}"}</code>,{" "}
                    <code className="font-mono">{"{{company_name}}"}</code>.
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
                          className="rounded-2xl border border-border bg-white p-5 shadow-card space-y-3"
                        >
                          <div className="flex items-center justify-between">
                            <span className="rounded-full bg-paper-warm px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ink">
                              Step {dr.step_number} · Day {draft.delay_days}
                            </span>
                            <label className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                              <input
                                type="checkbox"
                                checked={draft.active}
                                onChange={(e) => updateStep("active", e.target.checked)}
                                className="h-3.5 w-3.5 accent-[#C84B31]"
                              />
                              Active
                            </label>
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                              Delay (Days)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={30}
                              value={draft.delay_days}
                              onChange={(e) =>
                                updateStep("delay_days", Number(e.target.value))
                              }
                              className="mt-1 w-24 rounded-lg border border-border bg-paper px-2.5 py-1.5 font-mono text-xs text-ink"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                              Email Subject
                            </label>
                            <input
                              type="text"
                              value={draft.subject}
                              onChange={(e) => updateStep("subject", e.target.value)}
                              className="mt-1 w-full rounded-lg border border-border bg-paper px-2.5 py-1.5 text-xs text-ink"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                              Body Template
                            </label>
                            <textarea
                              rows={5}
                              value={draft.body_template}
                              onChange={(e) =>
                                updateStep("body_template", e.target.value)
                              }
                              className="mt-1 w-full rounded-lg border border-border bg-paper px-2.5 py-1.5 font-mono text-[11px] text-ink"
                            />
                          </div>

                          <button
                            type="button"
                            disabled={savingStep === dr.step_number}
                            onClick={() => void handleSaveDunningRule(dr.step_number)}
                            className="w-full rounded-xl bg-ink py-2 text-xs font-semibold text-paper hover:bg-ink/90 disabled:opacity-60"
                          >
                            {savingStep === dr.step_number
                              ? "Saving..."
                              : `Save Step ${dr.step_number}`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Dunning Cases + Local Dev Email Outbox */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div className="rounded-2xl border border-border bg-white p-5 shadow-card">
                    <h3 className="font-serif text-lg font-semibold text-ink">
                      Dunning Cases
                    </h3>
                    <div className="mt-3 space-y-2.5">
                      {data.dunningCases.map((dc) => (
                        <div
                          key={dc.id}
                          className="rounded-xl border border-border bg-paper/60 p-3.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="font-semibold text-ink">
                                {dc.customer_email}
                              </div>
                              <div className="font-mono text-[11px] text-ink-subtle">
                                {dc.stripe_invoice_id} · {formatCurrencyCents(dc.amount_cents)} ·{" "}
                                {dc.failure_reason}
                              </div>
                            </div>
                            <span
                              className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                                dc.status === "recovered"
                                  ? "bg-sage-soft text-sage"
                                  : dc.status === "open"
                                    ? "bg-amber-soft text-amber"
                                    : "bg-paper-warm text-ink-muted"
                              }`}
                            >
                              {dc.status} (Step {dc.current_step}/3)
                            </span>
                          </div>
                          {dc.status === "open" && dc.current_step < 3 && (
                            <div className="mt-2.5 flex justify-end">
                              <button
                                type="button"
                                onClick={() => void handleAdvanceCase(dc.id)}
                                className="rounded-lg border border-terracotta/40 bg-terracotta-soft px-3 py-1 text-[11px] font-semibold text-terracotta-dark hover:bg-terracotta hover:text-white transition"
                              >
                                Send Step {dc.current_step + 1} Reminder Now
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-border bg-white p-5 shadow-card">
                    <div className="flex items-center justify-between">
                      <h3 className="font-serif text-lg font-semibold text-ink">
                        Local Dev Email Outbox Preview
                      </h3>
                      <span className="font-mono text-[11px] text-ink-subtle">
                        {data.emailOutbox.length} sent
                      </span>
                    </div>
                    <div className="mt-3 max-h-[420px] space-y-3 overflow-y-auto pr-1">
                      {data.emailOutbox.map((mail) => (
                        <div
                          key={mail.id}
                          className="rounded-xl border border-border bg-paper/70 p-3.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-ink">{mail.subject}</span>
                            <span className="shrink-0 rounded bg-paper-warm px-2 py-0.5 font-mono text-[10px] text-ink-muted">
                              Step {mail.step_number} · {mail.provider}
                            </span>
                          </div>
                          <div className="mt-1 font-mono text-[11px] text-ink-subtle">
                            To: {mail.to_email} · Ref: {mail.provider_message_id}
                          </div>
                          <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-border/70 bg-white p-2.5 font-sans text-[11px] leading-relaxed text-ink-muted">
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
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  {/* Script Drop-in */}
                  <div className="rounded-2xl border border-border bg-white p-6 shadow-card">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-terracotta">
                          Option 1 · Vanilla Script
                        </span>
                        <h3 className="mt-1 font-serif text-xl font-semibold text-ink">
                          1-Line Drop-In `&lt;script&gt;` Snippet
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy("script", scriptSnippet)}
                        className="rounded-lg border border-border bg-paper px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink/40"
                      >
                        {copiedId === "script" ? "Copied ✓" : "Copy"}
                      </button>
                    </div>
                    <pre className="mt-4 overflow-x-auto rounded-xl bg-ink p-4 font-mono text-[11px] leading-relaxed text-paper">
                      {scriptSnippet}
                    </pre>
                  </div>

                  {/* React Hook */}
                  <div className="rounded-2xl border border-border bg-white p-6 shadow-card">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-terracotta">
                          Option 2 · React / Next.js
                        </span>
                        <h3 className="mt-1 font-serif text-xl font-semibold text-ink">
                          `usePotstickersCancelFlow` Hook
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy("react", reactHookSnippet)}
                        className="rounded-lg border border-border bg-paper px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink/40"
                      >
                        {copiedId === "react" ? "Copied ✓" : "Copy"}
                      </button>
                    </div>
                    <pre className="mt-4 overflow-x-auto rounded-xl bg-ink p-4 font-mono text-[11px] leading-relaxed text-paper">
                      {reactHookSnippet}
                    </pre>
                  </div>
                </div>

                {/* API Keys & Stripe Webhook Configuration */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div className="rounded-2xl border border-border bg-white p-6 shadow-card space-y-4">
                    <h3 className="font-serif text-xl font-semibold text-ink">
                      API Keys &amp; Key Rotation
                    </h3>
                    <div className="space-y-3 text-xs">
                      <div className="rounded-xl border border-border bg-paper p-3.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                          Publishable Widget Key (Client-safe)
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <code className="font-mono text-ink">{data.project.publicKey}</code>
                          <button
                            type="button"
                            onClick={() => handleCopy("pk", data.project.publicKey)}
                            className="text-terracotta font-semibold hover:underline"
                          >
                            {copiedId === "pk" ? "Copied" : "Copy"}
                          </button>
                        </div>
                      </div>

                      <div className="rounded-xl border border-border bg-paper p-3.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                          Secret Management API Key (SHA-256 hashed at rest)
                        </div>
                        <div className="mt-1 font-mono text-ink">
                          {data.project.apiKeyPrefix}
                        </div>
                      </div>
                    </div>

                    {rotatedSecret && (
                      <div className="rounded-xl border border-sage/30 bg-sage-soft p-3.5 text-xs">
                        <div className="font-semibold text-sage">
                          New Secret API Key (shown once):
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <code className="break-all font-mono text-ink">{rotatedSecret}</code>
                          <button
                            type="button"
                            onClick={() => handleCopy("sk", rotatedSecret)}
                            className="shrink-0 font-semibold text-sage hover:underline"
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
                      className="rounded-xl border border-terracotta bg-terracotta-soft px-4 py-2 text-xs font-semibold text-terracotta-dark transition hover:bg-terracotta hover:text-white disabled:opacity-60"
                    >
                      {rotatingKeys ? "Rotating..." : "Rotate API Keys"}
                    </button>
                  </div>

                  <div className="rounded-2xl border border-border bg-white p-6 shadow-card space-y-4">
                    <h3 className="font-serif text-xl font-semibold text-ink">
                      Stripe Webhook Endpoint
                    </h3>
                    <p className="text-xs leading-relaxed text-ink-muted">
                      Point your Stripe webhook endpoint to the URL below and set{" "}
                      <code className="font-mono text-ink">STRIPE_WEBHOOK_SECRET</code> in your environment. Every incoming payload is verified with HMAC-SHA256 and deduplicated by Stripe event ID.
                    </p>
                    <div className="rounded-xl border border-border bg-paper p-3.5 font-mono text-xs text-ink">
                      POST {origin}/api/webhooks/stripe
                    </div>
                    <div className="space-y-1.5 text-xs text-ink-muted">
                      <div className="font-semibold text-ink">Required Stripe Events:</div>
                      <ul className="space-y-1 font-mono text-[11px]">
                        <li>• invoice.payment_failed</li>
                        <li>• invoice.paid</li>
                        <li>• customer.subscription.deleted</li>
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
  );
}
