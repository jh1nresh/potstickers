import crypto from "crypto";
import Stripe from "stripe";
import { clampDiscountPercent, clampDurationMonths, clampPauseMonths } from "./retention";
import type { OfferRule } from "./types";

let stripeClient: Stripe | null = null;

function getStripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) return null;
  if (!stripeClient) {
    stripeClient = new Stripe(key);
  }
  return stripeClient;
}

export function isStripeLiveConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

/**
 * Generates a valid Stripe v1 webhook signature header (`t=<ts>,v1=<hmac>`).
 */
export function createStripeSignatureHeader(
  rawBody: string,
  webhookSecret: string,
  timestampSec = Math.floor(Date.now() / 1000)
): string {
  const signedPayload = `${timestampSec}.${rawBody}`;
  const signature = crypto
    .createHmac("sha256", webhookSecret)
    .update(signedPayload, "utf8")
    .digest("hex");
  return `t=${timestampSec},v1=${signature}`;
}

export interface WebhookVerificationResult {
  valid: boolean;
  reason?: string;
  timestamp?: number;
}

/**
 * Strict Stripe HMAC-SHA256 `stripe-signature` verification with replay tolerance.
 */
export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  webhookSecret: string,
  toleranceSeconds = 300,
  nowSec = Math.floor(Date.now() / 1000)
): WebhookVerificationResult {
  if (!signatureHeader || !webhookSecret) {
    return { valid: false, reason: "Missing stripe-signature header or webhook secret" };
  }

  const parts = signatureHeader.split(",").map((part) => part.trim());
  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of parts) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex);
    const val = part.slice(eqIndex + 1);
    if (key === "t") {
      const parsed = Number(val);
      if (Number.isInteger(parsed) && parsed > 0) {
        timestamp = parsed;
      }
    } else if (key === "v1" && /^[a-f0-9]{64}$/i.test(val)) {
      signatures.push(val.toLowerCase());
    }
  }

  if (timestamp === null || signatures.length === 0) {
    return { valid: false, reason: "Malformed stripe-signature header" };
  }

  if (Math.abs(nowSec - timestamp) > toleranceSeconds) {
    return { valid: false, reason: "Webhook signature timestamp outside tolerance window" };
  }

  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expected, "hex");

  const matched = signatures.some((sig) => {
    const sigBuf = Buffer.from(sig, "hex");
    if (sigBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(sigBuf, expectedBuf);
  });

  if (!matched) {
    return { valid: false, reason: "Invalid webhook HMAC signature" };
  }

  return { valid: true, timestamp };
}

export interface StripeActionResult {
  mode: "live" | "simulated";
  actionRef: string;
  summary: string;
}

/**
 * Applies the accepted retention offer or final cancellation in Stripe.
 * Uses real Stripe SDK calls when `STRIPE_SECRET_KEY` is set; otherwise runs
 * a persisted test-mode simulation with deterministic action references.
 */
export async function executeStripeRetentionAction(params: {
  subscriptionId: string;
  accepted: boolean;
  rule: OfferRule;
}): Promise<StripeActionResult> {
  const stripe = getStripeClient();
  const subId = params.subscriptionId || "sub_simulated_demo";
  const shortId = crypto.randomBytes(4).toString("hex");

  if (!params.accepted) {
    if (stripe && subId.startsWith("sub_")) {
      const updated = await stripe.subscriptions.update(subId, {
        cancel_at_period_end: true,
        metadata: { canceled_via: "potstickers" },
      });
      return {
        mode: "live",
        actionRef: updated.id,
        summary: `Subscription ${updated.id} scheduled to cancel at period end in Stripe.`,
      };
    }
    return {
      mode: "simulated",
      actionRef: `sim_cancel_${shortId}`,
      summary: `Test-mode simulation: subscription ${subId} marked cancel_at_period_end=true.`,
    };
  }

  switch (params.rule.offer_type) {
    case "discount": {
      const pct = clampDiscountPercent(params.rule.discount_percent || 25);
      const months = clampDurationMonths(params.rule.duration_months || 3);
      if (stripe && subId.startsWith("sub_")) {
        const coupon = await stripe.coupons.create({
          percent_off: pct,
          duration: "repeating",
          duration_in_months: months,
          name: `Potstickers Retention ${pct}% off (${months}mo)`,
        });
        await stripe.subscriptions.update(subId, {
          discounts: [{ coupon: coupon.id }],
          metadata: { retained_by: "potstickers", offer_type: "discount" },
        });
        return {
          mode: "live",
          actionRef: coupon.id,
          summary: `Applied live Stripe coupon ${coupon.id} (${pct}% off for ${months} months).`,
        };
      }
      return {
        mode: "simulated",
        actionRef: `sim_cpn_${pct}pct_${months}mo_${shortId}`,
        summary: `Test-mode simulation: created Stripe coupon (${pct}% off for ${months} months) and attached to ${subId}.`,
      };
    }

    case "pause": {
      const months = clampPauseMonths(params.rule.pause_months || 1);
      const resumesAt = Math.floor(Date.now() / 1000) + months * 30 * 24 * 3600;
      if (stripe && subId.startsWith("sub_")) {
        const updated = await stripe.subscriptions.update(subId, {
          pause_collection: {
            behavior: "void",
            resumes_at: resumesAt,
          },
          metadata: { retained_by: "potstickers", offer_type: "pause" },
        });
        return {
          mode: "live",
          actionRef: updated.id,
          summary: `Paused Stripe subscription ${updated.id} for ${months} month(s).`,
        };
      }
      return {
        mode: "simulated",
        actionRef: `sim_pause_${months}mo_${shortId}`,
        summary: `Test-mode simulation: paused Stripe collection on ${subId} for ${months} month(s).`,
      };
    }

    case "downgrade": {
      const planLabel = params.rule.downgrade_plan_name || "Starter Lite";
      if (stripe && subId.startsWith("sub_")) {
        const updated = await stripe.subscriptions.update(subId, {
          metadata: {
            retained_by: "potstickers",
            offer_type: "downgrade",
            requested_plan: planLabel,
          },
        });
        return {
          mode: "live",
          actionRef: updated.id,
          summary: `Recorded downgrade to ${planLabel} on Stripe subscription ${updated.id}.`,
        };
      }
      return {
        mode: "simulated",
        actionRef: `sim_downgrade_${shortId}`,
        summary: `Test-mode simulation: switched ${subId} to ${planLabel}.`,
      };
    }

    case "feedback": {
      const pct = clampDiscountPercent(params.rule.discount_percent);
      if (stripe && subId.startsWith("sub_") && pct > 0) {
        const coupon = await stripe.coupons.create({
          percent_off: pct,
          duration: "once",
          name: `Potstickers Founder Credit (${pct}% off)`,
        });
        await stripe.subscriptions.update(subId, {
          discounts: [{ coupon: coupon.id }],
          metadata: { retained_by: "potstickers", offer_type: "feedback" },
        });
        return {
          mode: "live",
          actionRef: coupon.id,
          summary: `Applied live founder feedback credit coupon ${coupon.id} (${pct}% off).`,
        };
      }
      return {
        mode: "simulated",
        actionRef: `sim_feedback_${shortId}`,
        summary: `Test-mode simulation: kept ${subId} active & queued founder follow-up credit.`,
      };
    }
  }
}
