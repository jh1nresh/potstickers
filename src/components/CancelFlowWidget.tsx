"use client";

import React, { useEffect, useState } from "react";
import { ArrowRight, Check, RotateCcw, X } from "lucide-react";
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
  frameless?: boolean;
  surface?: "stone" | "app";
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
  frameless = false,
  surface = "app",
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

  const isStone = surface === "stone";
  const t = isStone
    ? {
        card: "bg-stone-card border-stone-hairline",
        raised: "bg-stone-page border-stone-hairline",
        raisedMuted: "bg-stone-raised",
        ink: "text-stone-ink",
        secondary: "text-stone-secondary",
        muted: "text-stone-muted",
        hairline: "border-stone-hairline",
        rowIdle: "border-stone-hairline bg-stone-card hover:bg-stone-page",
        inputBg: "bg-stone-page focus:bg-stone-card",
        primaryDark: "bg-stone-ink text-stone-card hover:bg-stone-ink/90",
        secondaryBtn:
          "border-stone-hairline-strong bg-stone-card text-stone-secondary hover:bg-stone-page hover:text-stone-ink",
      }
    : {
        card: "bg-app-card border-app-hairline",
        raised: "bg-app-page border-app-hairline",
        raisedMuted: "bg-app-raised",
        ink: "text-app-ink",
        secondary: "text-app-secondary",
        muted: "text-app-muted",
        hairline: "border-app-hairline",
        rowIdle: "border-app-hairline bg-app-card hover:bg-app-page",
        inputBg: "bg-app-page focus:bg-app-card",
        primaryDark: "bg-app-ink text-white hover:bg-app-ink/90",
        secondaryBtn:
          "border-app-hairline-strong bg-app-card text-app-secondary hover:bg-app-page hover:text-app-ink",
      };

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

  const offerSummaryLabel = offer
    ? offer.offer_type === "discount"
      ? `${offer.discount_percent}% off for ${offer.duration_months} months`
      : offer.offer_type === "pause"
        ? `Pause billing for ${offer.pause_months} month${offer.pause_months === 1 ? "" : "s"}`
        : offer.offer_type === "downgrade"
          ? `${offer.downgrade_plan_name || "Starter Lite"} at ${formatCurrencyCents(
              offer.downgrade_price_cents
            )}/mo`
          : offer.discount_percent > 0
            ? `Founder credit · ${offer.discount_percent}% off`
            : "Founder priority follow-up"
    : "";

  const stepIndex = step === "reason" ? 1 : step === "offer" ? 2 : 3;

  return (
    <div
      className={
        frameless
          ? "w-full"
          : `w-full overflow-hidden rounded-[16px] border ${t.card} shadow-surface-float ${
              compact ? "" : "max-w-[520px]"
            }`
      }
    >
      {/* Top chrome bar */}
      {!frameless && (
        <div
          className={`flex h-12 items-center justify-between border-b ${t.hairline} ${
            isStone ? "bg-stone-page" : "bg-app-page"
          } px-5`}
        >
          <div className="flex items-center gap-2 text-[13px] font-medium">
            <span className={t.ink}>{projectName}</span>
            <span className={t.muted}>·</span>
            <span className={t.secondary}>Cancel subscription</span>
          </div>
          <div className="flex items-center gap-3">
            <span className={`font-mono text-[12px] ${t.muted} tabular-nums`}>
              Step {stepIndex} of 3
            </span>
            {embedded && (
              <button
                type="button"
                onClick={handleCloseEmbed}
                aria-label="Close modal"
                className={`inline-flex h-7 w-7 items-center justify-center rounded-[6px] ${t.muted} transition-colors duration-150 ease-unslop hover:${t.ink} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/35`}
              >
                <X size={16} strokeWidth={1.5} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Step progress track — animates transform only */}
      <div className={`h-[2px] w-full ${t.raisedMuted} overflow-hidden`}>
        <div
          className="h-full w-full origin-left bg-terracotta transition-transform duration-300 ease-unslop"
          style={{ transform: `scaleX(${stepIndex / 3})` }}
        />
      </div>

      <div className={compact ? "p-5 sm:p-6" : "p-6"}>
        {/* Subscription context bar */}
        <div
          className={`mb-5 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border ${t.raised} px-4 py-2.5 text-[13px]`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className={`font-medium ${t.ink}`}>{planName}</span>
            <span className={t.muted}>·</span>
            <span className={`truncate ${t.secondary}`}>{customerEmail}</span>
          </div>
          <span className={`font-mono text-[13px] font-medium ${t.ink} tabular-nums`}>
            {formatCurrencyCents(mrrCents)}/mo
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-[8px] border border-negative/20 bg-negative-soft px-4 py-2.5 text-[13px] text-negative"
          >
            {error}
          </div>
        )}

        {step === "reason" && (
          <form onSubmit={handleReasonSubmit} className="space-y-4">
            <div>
              <h3 className={`font-sans text-[18px] font-medium leading-6 ${t.ink}`}>
                What prompted the cancellation?
              </h3>
              <p className={`mt-1 text-[13px] leading-5 ${t.secondary}`}>
                Select the closest reason to see available options
              </p>
            </div>

            <div className="space-y-2">
              {EXIT_REASONS.map((reason) => {
                const active = selectedReason === reason.code;
                return (
                  <label
                    key={reason.code}
                    className={`flex cursor-pointer items-start gap-3 rounded-[8px] border px-4 py-2.5 transition-colors duration-150 ease-unslop ${
                      active
                        ? "border-terracotta/50 bg-terracotta-soft/55"
                        : t.rowIdle
                    }`}
                  >
                    <input
                      type="radio"
                      name="cancel_reason"
                      value={reason.code}
                      checked={active}
                      onChange={() => setSelectedReason(reason.code)}
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ease-unslop ${
                        active
                          ? "border-terracotta bg-terracotta"
                          : isStone
                            ? "border-stone-hairline-strong bg-stone-card"
                            : "border-app-hairline-strong bg-app-card"
                      }`}
                    >
                      {active && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                    </span>
                    <span className="min-w-0">
                      <span className={`block text-[14px] font-medium leading-5 ${t.ink}`}>
                        {reason.label}
                      </span>
                      {!compact && (
                        <span className={`mt-0.5 block text-[12px] leading-4 ${t.muted}`}>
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
                className={`mb-1.5 block text-[12px] leading-4 ${t.secondary}`}
              >
                Additional context <span className={t.muted}>(optional)</span>
              </label>
              <textarea
                id="potstickers-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Share a note"
                className={`w-full rounded-[8px] border ${t.hairline} ${t.inputBg} px-3 py-2 text-[14px] leading-5 ${t.ink} placeholder:${t.muted} transition-colors duration-150 ease-unslop focus:border-terracotta/60 focus:outline-none`}
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className={`text-[12px] ${t.muted}`}>
                Step {stepIndex} of 3 · Powered by Potstickers
              </span>
              <button
                type="submit"
                disabled={loading}
                className={`inline-flex h-10 items-center gap-2 rounded-[8px] px-4 text-[14px] font-medium transition-[background-color,transform] duration-150 ease-unslop active:scale-[0.98] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/35 ${t.primaryDark}`}
              >
                <span>{loading ? "Loading offer" : "Continue"}</span>
                <ArrowRight size={16} strokeWidth={1.5} />
              </button>
            </div>
          </form>
        )}

        {step === "offer" && offer && (
          <div className="space-y-5">
            <div className={`rounded-[12px] border border-terracotta/25 ${t.card} p-5`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[12px] leading-4 text-terracotta">
                  Retention offer
                </span>
                <span className={`font-mono text-[12px] leading-4 ${t.muted}`}>
                  {offerSummaryLabel}
                </span>
              </div>

              <h3 className={`mt-3 font-sans text-[20px] font-medium leading-[1.25] ${t.ink}`}>
                {offer.headline}
              </h3>
              <p className={`mt-2 text-[14px] leading-[22px] ${t.secondary}`}>
                {offer.description}
              </p>

              {/* Signature 1px dashed terracotta receipt-perforation rule */}
              <div className="mt-5 receipt-rule pt-4">
                {offer.offer_type === "discount" ? (
                  <div className="flex items-center justify-between text-[13px]">
                    <span className={t.secondary}>Adjusted monthly rate</span>
                    <span className="font-mono text-[15px] font-medium text-positive tabular-nums">
                      {formatCurrencyCents(
                        Math.round((mrrCents * (100 - offer.discount_percent)) / 100)
                      )}
                      /mo{" "}
                      <span className={`ml-1 text-[13px] font-normal ${t.muted} line-through`}>
                        {formatCurrencyCents(mrrCents)}
                      </span>
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-[13px]">
                    <span className={t.secondary}>Offer terms</span>
                    <span className={`font-mono text-[13px] font-medium ${t.ink} tabular-nums`}>
                      {offerSummaryLabel}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={loading}
                onClick={() => handleDecision(true)}
                className="inline-flex h-11 w-full items-center justify-center rounded-[8px] bg-terracotta px-5 text-[14px] font-medium text-white transition-[background-color,transform] duration-150 ease-unslop hover:bg-terracotta-hover active:scale-[0.98] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/40"
              >
                {loading ? "Applying in Stripe" : offer.cta_label}
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => handleDecision(false)}
                className={`inline-flex h-10 w-full items-center justify-center rounded-[8px] border px-4 text-[13px] font-medium transition-[background-color,color,transform] duration-150 ease-unslop active:scale-[0.98] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/35 ${t.secondaryBtn}`}
              >
                No thanks, cancel at period end
              </button>
            </div>
          </div>
        )}

        {step === "done" && session && (
          <div className="space-y-4">
            {session.outcome !== "canceled" ? (
              <div className={`rounded-[12px] border ${t.hairline} ${t.card} p-5`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-positive">
                    <Check size={16} strokeWidth={1.5} />
                    <span>Subscription retained</span>
                  </span>
                  <span className="font-mono text-[12px] font-medium text-positive tabular-nums">
                    {formatCurrencyCents(session.saved_mrr_cents)}/mo saved
                  </span>
                </div>

                <h3 className={`mt-3 font-sans text-[20px] font-medium leading-[1.25] ${t.ink}`}>
                  Your plan stays active
                </h3>
                <p className={`mt-1.5 text-[14px] leading-[22px] ${t.secondary}`}>
                  {actionInfo?.summary ||
                    "Your retention offer has been applied to your subscription."}
                </p>

                {/* Signature 1px dashed terracotta receipt-perforation rule */}
                <div className="mt-5 receipt-rule pt-4 space-y-2 font-mono text-[12px] leading-4">
                  <div className="flex justify-between gap-2">
                    <span className={t.muted}>Session ID</span>
                    <span className={t.ink}>{session.id}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className={t.muted}>Stripe mode</span>
                    <span className={t.ink}>{session.stripe_action_mode}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className={t.muted}>Action ref</span>
                    <span className={t.ink}>{session.stripe_action_ref}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className={`rounded-[12px] border ${t.raised} p-5`}>
                <div className={`text-[12px] font-medium ${t.muted}`}>
                  Cancellation scheduled
                </div>
                <h3 className={`mt-2 font-sans text-[20px] font-medium leading-[1.25] ${t.ink}`}>
                  Your plan ends after this billing cycle
                </h3>
                <p className={`mt-1.5 text-[14px] leading-[22px] ${t.secondary}`}>
                  {actionInfo?.summary ||
                    "Thank you for sharing feedback. You can reactivate at any time."}
                </p>
                <div
                  className={`mt-4 border-t ${t.hairline} pt-3 space-y-2 font-mono text-[12px] leading-4`}
                >
                  <div className="flex justify-between gap-2">
                    <span className={t.muted}>Session ID</span>
                    <span className={t.ink}>{session.id}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className={t.muted}>Action ref</span>
                    <span className={t.ink}>{session.stripe_action_ref}</span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-terracotta transition-colors duration-150 ease-unslop hover:text-terracotta-hover"
              >
                <RotateCcw size={16} strokeWidth={1.5} />
                <span>Run another test</span>
              </button>
              {embedded && (
                <button
                  type="button"
                  onClick={handleCloseEmbed}
                  className={`inline-flex h-9 items-center rounded-[8px] px-4 text-[13px] font-medium transition-[background-color,transform] duration-150 ease-unslop active:scale-[0.98] ${t.primaryDark}`}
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
