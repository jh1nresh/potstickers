import crypto from "crypto";
import Stripe from "stripe";
import { clampDiscountPercent, clampDurationMonths, clampPauseMonths } from "./retention";
import type { OfferRule } from "./types";

let stripeClient: Stripe | null = null;
let cachedStripeKey: string | null = null;

function getStripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) return null;
  if (!stripeClient || cachedStripeKey !== key) {
    stripeClient = new Stripe(key);
    cachedStripeKey = key;
  }
  return stripeClient;
}

export const isStripeLiveConfigured = (): boolean => Boolean(process.env.STRIPE_SECRET_KEY?.trim());

export function createStripeSignatureHeader(
  rawBody: string,
  webhookSecret: string,
  timestampSec = Math.floor(Date.now() / 1000)
): string {
  const sig = crypto.createHmac("sha256", webhookSecret).update(`${timestampSec}.${rawBody}`, "utf8").digest("hex");
  return `t=${timestampSec},v1=${sig}`;
}

export interface WebhookVerificationResult {
  valid: boolean;
  reason?: string;
  timestamp?: number;
}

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

  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of signatureHeader.split(",")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq);
    const val = trimmed.slice(eq + 1);
    if (key === "t" && /^\d+$/.test(val)) {
      const parsed = Number(val);
      if (Number.isSafeInteger(parsed) && parsed > 0) timestamp = parsed;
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

  const expectedBuf = crypto.createHmac("sha256", webhookSecret).update(`${timestamp}.${rawBody}`, "utf8").digest();
  const matched = signatures.some((sig) => {
    const sigBuf = Buffer.from(sig, "hex");
    return sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf);
  });

  return matched ? { valid: true, timestamp } : { valid: false, reason: "Invalid webhook HMAC signature" };
}

export interface StripeActionResult {
  mode: "live" | "simulated";
  actionRef: string;
  summary: string;
}

export async function executeStripeRetentionAction(params: {
  subscriptionId: string;
  accepted: boolean;
  rule: OfferRule;
}): Promise<StripeActionResult> {
  const stripe = getStripeClient();
  const subId = params.subscriptionId || "sub_simulated_demo";
  const live = Boolean(stripe && subId.startsWith("sub_"));
  const shortId = crypto.randomBytes(4).toString("hex");

  if (!params.accepted) {
    if (live && stripe) {
      const updated = await stripe.subscriptions.update(subId, { cancel_at_period_end: true, metadata: { canceled_via: "potstickers" } });
      return { mode: "live", actionRef: updated.id, summary: `Subscription ${updated.id} scheduled to cancel at period end in Stripe.` };
    }
    return { mode: "simulated", actionRef: `sim_cancel_${shortId}`, summary: `Test-mode simulation: subscription ${subId} marked cancel_at_period_end=true.` };
  }

  switch (params.rule.offer_type) {
    case "discount": {
      const pct = clampDiscountPercent(params.rule.discount_percent || 25);
      const months = clampDurationMonths(params.rule.duration_months || 3);
      if (live && stripe) {
        const coupon = await stripe.coupons.create({ percent_off: pct, duration: "repeating", duration_in_months: months, name: `Potstickers Retention ${pct}% off (${months}mo)` });
        await stripe.subscriptions.update(subId, { discounts: [{ coupon: coupon.id }], metadata: { retained_by: "potstickers", offer_type: "discount" } });
        return { mode: "live", actionRef: coupon.id, summary: `Applied live Stripe coupon ${coupon.id} (${pct}% off for ${months} months).` };
      }
      return { mode: "simulated", actionRef: `sim_cpn_${pct}pct_${months}mo_${shortId}`, summary: `Test-mode simulation: created Stripe coupon (${pct}% off for ${months} months) and attached to ${subId}.` };
    }
    case "pause": {
      const months = clampPauseMonths(params.rule.pause_months || 1);
      if (live && stripe) {
        const resumesAt = Math.floor(Date.now() / 1000) + months * 30 * 24 * 3600;
        const updated = await stripe.subscriptions.update(subId, { pause_collection: { behavior: "void", resumes_at: resumesAt }, metadata: { retained_by: "potstickers", offer_type: "pause" } });
        return { mode: "live", actionRef: updated.id, summary: `Paused Stripe subscription ${updated.id} for ${months} month(s).` };
      }
      return { mode: "simulated", actionRef: `sim_pause_${months}mo_${shortId}`, summary: `Test-mode simulation: paused Stripe collection on ${subId} for ${months} month(s).` };
    }
    case "downgrade": {
      const plan = params.rule.downgrade_plan_name || "Starter Lite";
      if (live && stripe) {
        const updated = await stripe.subscriptions.update(subId, { metadata: { retained_by: "potstickers", offer_type: "downgrade", requested_plan: plan } });
        return { mode: "live", actionRef: updated.id, summary: `Recorded downgrade to ${plan} on Stripe subscription ${updated.id}.` };
      }
      return { mode: "simulated", actionRef: `sim_downgrade_${shortId}`, summary: `Test-mode simulation: switched ${subId} to ${plan}.` };
    }
    case "feedback": {
      const pct = clampDiscountPercent(params.rule.discount_percent);
      if (live && stripe && pct > 0) {
        const coupon = await stripe.coupons.create({ percent_off: pct, duration: "once", name: `Potstickers Founder Credit (${pct}% off)` });
        await stripe.subscriptions.update(subId, { discounts: [{ coupon: coupon.id }], metadata: { retained_by: "potstickers", offer_type: "feedback" } });
        return { mode: "live", actionRef: coupon.id, summary: `Applied live founder feedback credit coupon ${coupon.id} (${pct}% off).` };
      }
      return { mode: "simulated", actionRef: `sim_feedback_${shortId}`, summary: `Test-mode simulation: kept ${subId} active & queued founder follow-up credit.` };
    }
  }
}
