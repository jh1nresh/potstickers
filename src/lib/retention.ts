import type { CancelOutcome, ExitReasonCode, ExitReasonMeta, OfferRule, OfferType } from "./types";

export const EXIT_REASONS: ExitReasonMeta[] = [
  { code: "too_expensive", label: "Too expensive for our current budget", helper: "Pricing doesn't match how much we're using right now" },
  { code: "missing_features", label: "Missing features we need", helper: "A workflow or integration we rely on isn't supported yet" },
  { code: "switching_competitor", label: "Switching to another tool", helper: "Consolidating our stack or moving to a different provider" },
  { code: "temporary_pause", label: "Taking a temporary break", helper: "Project is paused for a few weeks and we'll be back later" },
  { code: "technical_issues", label: "Ran into bugs or technical issues", helper: "Performance, reliability, or setup friction got in the way" },
  { code: "other", label: "Other reason", helper: "Something else — tell us what happened" },
];

export const EXIT_REASON_CODES: ExitReasonCode[] = EXIT_REASONS.map((r) => r.code);

const REASON_LABELS = new Map(EXIT_REASONS.map((r) => [r.code, r.label]));
const clampInt = (n: number, min: number, max: number, fallback: number): number =>
  Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;

export const isExitReasonCode = (v: string): v is ExitReasonCode => REASON_LABELS.has(v as ExitReasonCode);
export const getExitReasonLabel = (code: ExitReasonCode): string => REASON_LABELS.get(code) ?? "Other reason";
export const clampDiscountPercent = (p: number): number => clampInt(p, 0, 95, 0);
export const clampDurationMonths = (m: number): number => clampInt(m, 1, 24, 1);
export const clampPauseMonths = (m: number): number => clampInt(m, 1, 6, 1);

/**
 * Deterministic MRR preservation math (exact integer cents, overflow-safe).
 * Invariants: integer, 0 <= saved <= safeMrr, canceled always 0.
 */
export function calculateSavedMrrCents(params: {
  mrrCents: number;
  offerType: OfferType;
  accepted: boolean;
  discountPercent?: number;
  downgradePriceCents?: number;
}): number {
  const safeMrr = Number.isFinite(params.mrrCents)
    ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.round(params.mrrCents)))
    : 0;
  if (!params.accepted || safeMrr === 0) return 0;

  switch (params.offerType) {
    case "discount": {
      const keepPct = 100 - clampDiscountPercent(params.discountPercent ?? 0);
      // Overflow-safe integer rounding for arbitrary safe integer MRR
      const retained = Math.floor(safeMrr / 100) * keepPct + Math.round(((safeMrr % 100) * keepPct) / 100);
      return Math.max(0, Math.min(safeMrr, retained));
    }
    case "pause":
    case "feedback":
      return safeMrr;
    case "downgrade": {
      const dg = Number.isFinite(params.downgradePriceCents)
        ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.round(params.downgradePriceCents ?? 0)))
        : 0;
      return Math.min(safeMrr, dg);
    }
  }
}

export const outcomeForOfferType = (offerType: OfferType, accepted: boolean): CancelOutcome =>
  accepted ? (`saved_${offerType}` as CancelOutcome) : "canceled";

export const isSavedOutcome = (outcome: CancelOutcome): boolean => outcome.startsWith("saved_");

export function calculateSaveRate(savedCount: number, totalCompleted: number): number {
  if (!Number.isFinite(totalCompleted) || totalCompleted <= 0) return 0;
  if (!Number.isFinite(savedCount) || savedCount <= 0) return 0;
  return Math.round((Math.min(savedCount, totalCompleted) / totalCompleted) * 1000) / 10;
}

export function selectOfferRule(rules: OfferRule[], reasonCode: ExitReasonCode): OfferRule {
  let exact: OfferRule | undefined;
  let otherFallback: OfferRule | undefined;
  let firstActive: OfferRule | undefined;

  for (const r of rules) {
    if (!r.active) continue;
    if (!firstActive || r.priority < firstActive.priority) firstActive = r;
    if (r.reason_code === reasonCode && (!exact || r.priority < exact.priority)) exact = r;
    if (r.reason_code === "other" && (!otherFallback || r.priority < otherFallback.priority)) otherFallback = r;
  }

  if (exact) return exact;
  if (otherFallback) return otherFallback;
  if (firstActive) return firstActive;

  return {
    id: "fallback-rule",
    project_id: "default",
    reason_code: reasonCode,
    reason_label: getExitReasonLabel(reasonCode),
    offer_type: "discount",
    headline: "Stay for 25% off your next 3 months",
    description: "We'd hate to see you leave. Take 25% off while you decide if we're still the right fit.",
    cta_label: "Claim 25% off for 3 months",
    discount_percent: 25,
    duration_months: 3,
    pause_months: 0,
    downgrade_plan_name: "",
    downgrade_price_cents: 0,
    active: true,
    priority: 99,
    updated_at: new Date().toISOString(),
  };
}

const currencyFormatters = new Map<string, Intl.NumberFormat>();

export function formatCurrencyCents(cents: number, currency = "USD"): string {
  const code = /^[A-Za-z]{3}$/.test(currency) ? currency.toUpperCase() : "USD";
  let fmt = currencyFormatters.get(code);
  if (!fmt) {
    try {
      fmt = new Intl.NumberFormat("en-US", { style: "currency", currency: code, minimumFractionDigits: 0, maximumFractionDigits: 0 });
    } catch {
      fmt = currencyFormatters.get("USD") ?? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0 });
    }
    currencyFormatters.set(code, fmt);
  }
  const safe = Number.isFinite(cents) ? Math.max(0, cents) : 0;
  return fmt.format(Math.round(safe / 100));
}

export function renderDunningTemplate(
  template: string,
  vars: { customer_email: string; amount: string; invoice_id: string; update_payment_url: string; company_name: string }
): string {
  return template.replace(/\{\{(customer_email|amount|invoice_id|update_payment_url|company_name)\}\}/g, (_, k: keyof typeof vars) => vars[k]);
}
