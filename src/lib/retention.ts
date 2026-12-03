import type {
  CancelOutcome,
  ExitReasonCode,
  ExitReasonMeta,
  OfferRule,
  OfferType,
} from "./types";

export const EXIT_REASONS: ExitReasonMeta[] = [
  {
    code: "too_expensive",
    label: "Too expensive for our current budget",
    helper: "Pricing doesn't match how much we're using right now",
  },
  {
    code: "missing_features",
    label: "Missing features we need",
    helper: "A workflow or integration we rely on isn't supported yet",
  },
  {
    code: "switching_competitor",
    label: "Switching to another tool",
    helper: "Consolidating our stack or moving to a different provider",
  },
  {
    code: "temporary_pause",
    label: "Taking a temporary break",
    helper: "Project is paused for a few weeks and we'll be back later",
  },
  {
    code: "technical_issues",
    label: "Ran into bugs or technical issues",
    helper: "Performance, reliability, or setup friction got in the way",
  },
  {
    code: "other",
    label: "Other reason",
    helper: "Something else — tell us what happened",
  },
];

export const EXIT_REASON_CODES: ExitReasonCode[] = EXIT_REASONS.map((r) => r.code);

export function isExitReasonCode(value: string): value is ExitReasonCode {
  return EXIT_REASON_CODES.includes(value as ExitReasonCode);
}

export function getExitReasonLabel(code: ExitReasonCode): string {
  return EXIT_REASONS.find((r) => r.code === code)?.label ?? "Other reason";
}

export function clampDiscountPercent(percent: number): number {
  if (!Number.isFinite(percent)) return 0;
  return Math.max(0, Math.min(95, Math.round(percent)));
}

export function clampDurationMonths(months: number): number {
  if (!Number.isFinite(months)) return 1;
  return Math.max(1, Math.min(24, Math.round(months)));
}

export function clampPauseMonths(months: number): number {
  if (!Number.isFinite(months)) return 1;
  return Math.max(1, Math.min(6, Math.round(months)));
}

/**
 * Deterministic MRR preservation math.
 * Invariants:
 * - Always returns an integer >= 0
 * - Never exceeds original mrrCents (even if discount/downgrade inputs are malformed)
 * - Canceled always returns 0
 */
export function calculateSavedMrrCents(params: {
  mrrCents: number;
  offerType: OfferType;
  accepted: boolean;
  discountPercent?: number;
  downgradePriceCents?: number;
}): number {
  const safeMrr = Number.isFinite(params.mrrCents)
    ? Math.max(0, Math.round(params.mrrCents))
    : 0;

  if (!params.accepted || safeMrr === 0) {
    return 0;
  }

  switch (params.offerType) {
    case "discount": {
      const pct = clampDiscountPercent(params.discountPercent ?? 0);
      const retained = Math.round((safeMrr * (100 - pct)) / 100);
      return Math.max(0, Math.min(safeMrr, retained));
    }
    case "pause": {
      // Pausing preserves the subscriber relationship & recurring MRR upon resume.
      return safeMrr;
    }
    case "downgrade": {
      const downgradeCents = Number.isFinite(params.downgradePriceCents)
        ? Math.max(0, Math.round(params.downgradePriceCents ?? 0))
        : 0;
      return Math.min(safeMrr, downgradeCents);
    }
    case "feedback": {
      return safeMrr;
    }
  }
}

export function outcomeForOfferType(offerType: OfferType, accepted: boolean): CancelOutcome {
  if (!accepted) return "canceled";
  switch (offerType) {
    case "discount":
      return "saved_discount";
    case "pause":
      return "saved_pause";
    case "downgrade":
      return "saved_downgrade";
    case "feedback":
      return "saved_feedback";
  }
}

export function isSavedOutcome(outcome: CancelOutcome): boolean {
  return (
    outcome === "saved_discount" ||
    outcome === "saved_pause" ||
    outcome === "saved_downgrade" ||
    outcome === "saved_feedback"
  );
}

/**
 * Save rate percentage bounded strictly within [0, 100] with 1 decimal precision.
 */
export function calculateSaveRate(savedCount: number, totalCompleted: number): number {
  if (!Number.isFinite(totalCompleted) || totalCompleted <= 0) return 0;
  if (!Number.isFinite(savedCount) || savedCount <= 0) return 0;
  const clampedSaved = Math.min(savedCount, totalCompleted);
  return Math.round((clampedSaved / totalCompleted) * 1000) / 10;
}

/**
 * Routes an exit reason to the best active OfferRule.
 * 1. Exact active match for `reasonCode` (ordered by priority ascending)
 * 2. Fallback active rule for `"other"`
 * 3. First active rule in list
 * 4. Safe built-in fallback rule if all rules were deactivated
 */
export function selectOfferRule(rules: OfferRule[], reasonCode: ExitReasonCode): OfferRule {
  const activeRules = rules
    .filter((r) => r.active)
    .sort((a, b) => a.priority - b.priority);

  const exact = activeRules.find((r) => r.reason_code === reasonCode);
  if (exact) return exact;

  const otherFallback = activeRules.find((r) => r.reason_code === "other");
  if (otherFallback) return otherFallback;

  if (activeRules.length > 0) return activeRules[0];

  return {
    id: "fallback-rule",
    project_id: "default",
    reason_code: reasonCode,
    reason_label: getExitReasonLabel(reasonCode),
    offer_type: "discount",
    headline: "Stay for 25% off your next 3 months",
    description:
      "We'd hate to see you leave. Take 25% off while you decide if we're still the right fit.",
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

export function formatCurrencyCents(cents: number, currency = "USD"): string {
  const amount = Math.round((Number.isFinite(cents) ? cents : 0) / 100);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function renderDunningTemplate(
  template: string,
  vars: {
    customer_email: string;
    amount: string;
    invoice_id: string;
    update_payment_url: string;
    company_name: string;
  }
): string {
  return template
    .replaceAll("{{customer_email}}", vars.customer_email)
    .replaceAll("{{amount}}", vars.amount)
    .replaceAll("{{invoice_id}}", vars.invoice_id)
    .replaceAll("{{update_payment_url}}", vars.update_payment_url)
    .replaceAll("{{company_name}}", vars.company_name);
}
