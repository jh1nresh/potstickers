"use client";

import React, { useEffect, useState } from "react";
import { EXIT_REASONS, formatCurrencyCents } from "@/lib/retention";
import type { CancelSession, ExitReasonCode, OfferRule } from "@/lib/types";

export interface CancelFlowWidgetProps {
  apiKey: string;
  customerId?: string;
  customerEmail?: string;
  subscriptionId?: string;
  planName?: string;
  mrrCents?: number;
  embedded?: boolean;
  compact?: boolean;
  onSessionComplete?: (payload: {
    session: CancelSession;
    action: { mode: string; actionRef: string; summary: string };
  }) => void;
}

type WidgetStep = "reason" | "offer" | "done";

export function CancelFlowWidget({
  apiKey,
  customerId = "cus_demo_901",
  customerEmail = "founder@northstar.io",
  subscriptionId = "sub_1QDemoPlan99",
  planName = "Growth Plan",
  mrrCents = 19900,
  embedded = false,
  compact = false,
  onSessionComplete,
}: CancelFlowWidgetProps) {
  const [step, setStep] = useState<WidgetStep>("reason");
  const [selectedReason, setSelectedReason] = useState<ExitReasonCode>("too_expensive");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("Acme Cloud");

  const [session, setSession] = useState<CancelSession | null>(null);
  const [offer, setOffer] = useState<OfferRule | null>(null);
  const [actionInfo, setActionInfo] = useState<{
    mode: string;
    actionRef: string;
    summary: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/widget/config?key=${encodeURIComponent(apiKey)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.project?.name) {
          setProjectName(data.project.name);
        }
      })
      .catch(() => {
        // Keep default project name
      });
    return () => {
      active = false;
    };
  }, [apiKey]);

  async function handleReasonSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/widget/session", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-potstickers-key": apiKey,
        },
        body: JSON.stringify({
          customerId,
          customerEmail,
          subscriptionId,
          planName,
          mrrCents,
          reasonCode: selectedReason,
          reasonNote: note,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not start cancel session");
      }
      setSession(data.session);
      setOffer(data.offer);
      setStep("offer");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  async function handleDecision(accepted: boolean) {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/widget/session/${session.id}/complete`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-potstickers-key": apiKey,
        },
        body: JSON.stringify({ accepted }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not complete session");
      }
      setSession(data.session);
      setActionInfo(data.action);
      setStep("done");

      const payload = { session: data.session, action: data.action };
      onSessionComplete?.(payload);
      if (embedded && typeof window !== "undefined" && window.parent !== window) {
        window.parent.postMessage(
          { source: "potstickers-widget", type: "complete", payload },
          "*"
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process action");
    } finally {
      setLoading(false);
    }
  }

  function handleReset() {
    setStep("reason");
    setSession(null);
    setOffer(null);
    setActionInfo(null);
    setNote("");
    setError(null);
  }

  function handleCloseEmbed() {
    if (embedded && typeof window !== "undefined" && window.parent !== window) {
      window.parent.postMessage({ source: "potstickers-widget", type: "close" }, "*");
    }
  }

  const offerBadgeText = offer
    ? offer.offer_type === "discount"
      ? `${offer.discount_percent}% OFF · ${offer.duration_months} MO`
      : offer.offer_type === "pause"
        ? `PAUSE ${offer.pause_months} MO · $0 BILLED`
        : offer.offer_type === "downgrade"
          ? `${offer.downgrade_plan_name || "STARTER LITE"} · ${formatCurrencyCents(
              offer.downgrade_price_cents
            )}/MO`
          : offer.discount_percent > 0
            ? `FOUNDER CREDIT · ${offer.discount_percent}% OFF`
            : "FOUNDER PRIORITY"
    : "";

  const stepIndex = step === "reason" ? 1 : step === "offer" ? 2 : 3;

  return (
    <div
      className={`w-full rounded-2xl border border-border bg-white shadow-modal overflow-hidden ${
        compact ? "" : "max-w-[540px]"
      }`}
    >
      {/* Top chrome bar */}
      <div className="flex items-center justify-between border-b border-border bg-paper-warm/70 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-terracotta" />
          <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            {projectName} · Cancel Subscription
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs text-ink-subtle tabular-nums">
            Step {stepIndex}/3
          </span>
          {embedded && (
            <button
              type="button"
              onClick={handleCloseEmbed}
              aria-label="Close modal"
              className="rounded-md px-1.5 py-0.5 text-sm text-ink-muted hover:bg-border/60 hover:text-ink"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Step progress bar */}
      <div className="h-1 w-full bg-paper-warm">
        <div
          className="h-full bg-terracotta transition-all duration-300"
          style={{ width: `${(stepIndex / 3) * 100}%` }}
        />
      </div>

      <div className={compact ? "p-5" : "p-6 sm:p-7"}>
        {/* Subscription context pill */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-paper px-3.5 py-2.5 text-xs">
          <div>
            <span className="font-semibold text-ink">{planName}</span>
            <span className="mx-1.5 text-ink-subtle">·</span>
            <span className="text-ink-muted">{customerEmail}</span>
          </div>
          <span className="font-mono font-semibold text-ink tabular-nums">
            {formatCurrencyCents(mrrCents)}/mo
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
          >
            {error}
          </div>
        )}

        {step === "reason" && (
          <form onSubmit={handleReasonSubmit} className="space-y-4">
            <div>
              <h3 className="font-serif text-xl font-semibold text-ink">
                Before you go — what prompted the cancel?
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                Pick the closest reason. Your answer shapes the options we show next.
              </p>
            </div>

            <div className="space-y-2">
              {EXIT_REASONS.map((reason) => {
                const active = selectedReason === reason.code;
                return (
                  <label
                    key={reason.code}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                      active
                        ? "border-terracotta bg-terracotta-soft/70"
                        : "border-border bg-white hover:border-ink-subtle/50 hover:bg-paper/60"
                    }`}
                  >
                    <input
                      type="radio"
                      name="cancel_reason"
                      value={reason.code}
                      checked={active}
                      onChange={() => setSelectedReason(reason.code)}
                      className="mt-0.5 h-4 w-4 accent-[#C84B31]"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-ink">
                        {reason.label}
                      </span>
                      {!compact && (
                        <span className="block text-xs text-ink-muted">
                          {reason.helper}
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>

            <div>
              <label
                htmlFor="potstickers-note"
                className="mb-1 block text-xs font-medium text-ink-muted"
              >
                Anything else we should know? <span className="text-ink-subtle">(optional)</span>
              </label>
              <textarea
                id="potstickers-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Pausing for Q4, or missing a specific integration..."
                className="w-full rounded-xl border border-border bg-paper/50 px-3 py-2 text-sm text-ink placeholder:text-ink-subtle focus:border-terracotta focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-ink-subtle">
                Powered by <span className="font-semibold text-ink-muted">Potstickers</span>
              </span>
              <button
                type="submit"
                disabled={loading}
                className="rounded-xl bg-ink px-5 py-2.5 text-sm font-semibold text-paper transition hover:bg-ink/90 disabled:opacity-60"
              >
                {loading ? "Loading offer..." : "Continue →"}
              </button>
            </div>
          </form>
        )}

        {step === "offer" && offer && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-terracotta/25 bg-terracotta-soft/75 p-5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-terracotta px-2.5 py-1 font-mono text-[11px] font-semibold tracking-wide text-white">
                {offerBadgeText}
              </div>
              <h3 className="mt-3 font-serif text-2xl font-semibold leading-snug text-ink">
                {offer.headline}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                {offer.description}
              </p>

              {offer.offer_type === "discount" && (
                <div className="mt-4 flex items-center justify-between rounded-xl border border-terracotta/20 bg-white/90 px-4 py-2.5 text-xs">
                  <span className="text-ink-muted">New monthly rate</span>
                  <span className="font-mono text-sm font-bold text-sage tabular-nums">
                    {formatCurrencyCents(
                      Math.round((mrrCents * (100 - offer.discount_percent)) / 100)
                    )}
                    /mo{" "}
                    <span className="font-normal text-ink-subtle line-through">
                      {formatCurrencyCents(mrrCents)}
                    </span>
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={loading}
                onClick={() => handleDecision(true)}
                className="w-full rounded-xl bg-terracotta px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-terracotta-dark disabled:opacity-60"
              >
                {loading ? "Applying in Stripe..." : offer.cta_label}
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => handleDecision(false)}
                className="w-full rounded-xl border border-border bg-white px-4 py-2.5 text-xs font-medium text-ink-muted transition hover:border-ink/30 hover:text-ink disabled:opacity-60"
              >
                No thanks, confirm cancellation at period end
              </button>
            </div>
          </div>
        )}

        {step === "done" && session && (
          <div className="space-y-4">
            {session.outcome !== "canceled" ? (
              <div className="rounded-2xl border border-sage/25 bg-sage-soft p-5">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-sage px-2.5 py-1 font-mono text-[11px] font-semibold text-white">
                  SUBSCRIPTION SAVED · {formatCurrencyCents(session.saved_mrr_cents)}/MO RETAINED
                </div>
                <h3 className="mt-3 font-serif text-2xl font-semibold text-ink">
                  You&apos;re all set — glad you&apos;re staying!
                </h3>
                <p className="mt-1.5 text-sm text-ink-muted">
                  {actionInfo?.summary || "Your retention offer has been applied to your subscription."}
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-border bg-paper p-5">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-ink px-2.5 py-1 font-mono text-[11px] font-semibold text-paper">
                  CANCELLATION SCHEDULED
                </div>
                <h3 className="mt-3 font-serif text-2xl font-semibold text-ink">
                  Your plan will end after this billing cycle
                </h3>
                <p className="mt-1.5 text-sm text-ink-muted">
                  {actionInfo?.summary || "Thank you for your feedback. You can reactivate anytime."}
                </p>
              </div>
            )}

            <div className="rounded-xl border border-border bg-paper/70 px-4 py-3 font-mono text-xs text-ink-muted space-y-1">
              <div className="flex justify-between gap-2">
                <span>Session ID</span>
                <span className="text-ink">{session.id}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Stripe Mode</span>
                <span className="uppercase text-ink">{session.stripe_action_mode}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Action Ref</span>
                <span className="text-ink">{session.stripe_action_ref}</span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={handleReset}
                className="text-xs font-semibold text-terracotta hover:text-terracotta-dark"
              >
                ↺ Run another flow test
              </button>
              {embedded && (
                <button
                  type="button"
                  onClick={handleCloseEmbed}
                  className="rounded-lg bg-ink px-4 py-2 text-xs font-semibold text-paper hover:bg-ink/90"
                >
                  Return to app
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
