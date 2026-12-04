import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticatePublicWidgetKey } from "@/lib/auth";
import { completeCancelSession, getCancelSession, listOfferRules } from "@/lib/db";
import { parseJsonBody, widgetCorsHeaders } from "@/lib/http";
import { calculateSavedMrrCents, outcomeForOfferType, selectOfferRule } from "@/lib/retention";
import { executeStripeRetentionAction } from "@/lib/stripe";

const CORS = widgetCorsHeaders("POST");
const completeSchema = z.object({ apiKey: z.string().min(1).optional(), accepted: z.boolean() });
const inFlightCompletions = new Set<string>();

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const body = await parseJsonBody(req, completeSchema, CORS);
  if ("response" in body) return body.response;

  const auth = authenticatePublicWidgetKey(req.headers.get("x-potstickers-key") ?? body.data.apiKey);
  if (!auth.ok || !auth.project) {
    return NextResponse.json({ error: auth.error || "Unauthorized" }, { status: auth.status || 401, headers: CORS });
  }

  const { id } = await context.params;
  const existing = getCancelSession(id);
  if (!existing || existing.project_id !== auth.project.id) {
    return NextResponse.json({ error: "Cancel session not found" }, { status: 404, headers: CORS });
  }
  if (existing.outcome !== "started" || inFlightCompletions.has(id)) {
    return NextResponse.json({ error: "Cancel session has already been completed", session: existing }, { status: 409, headers: CORS });
  }

  inFlightCompletions.add(id);
  try {
    const rules = listOfferRules(auth.project.id);
    const matchedRule = rules.find((r) => r.id === existing.offered_rule_id) ?? selectOfferRule(rules, existing.reason_code);
    const stripeAction = await executeStripeRetentionAction({
      subscriptionId: existing.subscription_id,
      accepted: body.data.accepted,
      rule: matchedRule,
    });
    const outcome = outcomeForOfferType(matchedRule.offer_type, body.data.accepted);
    const savedMrrCents = calculateSavedMrrCents({
      mrrCents: existing.mrr_cents,
      offerType: matchedRule.offer_type,
      accepted: body.data.accepted,
      discountPercent: matchedRule.discount_percent,
      downgradePriceCents: matchedRule.downgrade_price_cents,
    });
    const updated = completeCancelSession({
      id: existing.id,
      outcome,
      saved_mrr_cents: savedMrrCents,
      stripe_action_mode: stripeAction.mode,
      stripe_action_ref: stripeAction.actionRef,
    });
    if (!updated) {
      return NextResponse.json(
        { error: "Cancel session has already been completed", session: getCancelSession(id) },
        { status: 409, headers: CORS }
      );
    }
    return NextResponse.json({ session: updated, action: stripeAction }, { headers: CORS });
  } finally {
    inFlightCompletions.delete(id);
  }
}
