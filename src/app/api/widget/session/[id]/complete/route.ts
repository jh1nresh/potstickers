import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticatePublicWidgetKey } from "@/lib/auth";
import {
  completeCancelSession,
  getCancelSession,
  listOfferRules,
} from "@/lib/db";
import {
  calculateSavedMrrCents,
  outcomeForOfferType,
  selectOfferRule,
} from "@/lib/retention";
import { executeStripeRetentionAction } from "@/lib/stripe";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-potstickers-key",
};

const completeSchema = z.object({
  apiKey: z.string().min(1).optional(),
  accepted: z.boolean(),
});

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const parsed = completeSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const key = req.headers.get("x-potstickers-key") ?? parsed.data.apiKey;
  const auth = authenticatePublicWidgetKey(key);
  if (!auth.ok || !auth.project) {
    return NextResponse.json(
      { error: auth.error || "Unauthorized" },
      { status: auth.status || 401, headers: CORS_HEADERS }
    );
  }

  const { id } = await context.params;
  const existing = getCancelSession(id);
  if (!existing || existing.project_id !== auth.project.id) {
    return NextResponse.json(
      { error: "Cancel session not found" },
      { status: 404, headers: CORS_HEADERS }
    );
  }

  if (existing.outcome !== "started") {
    return NextResponse.json(
      { error: "Cancel session has already been completed", session: existing },
      { status: 409, headers: CORS_HEADERS }
    );
  }

  const rules = listOfferRules(auth.project.id);
  const matchedRule =
    rules.find((r) => r.id === existing.offered_rule_id) ??
    selectOfferRule(rules, existing.reason_code);

  const stripeAction = await executeStripeRetentionAction({
    subscriptionId: existing.subscription_id,
    accepted: parsed.data.accepted,
    rule: matchedRule,
  });

  const outcome = outcomeForOfferType(matchedRule.offer_type, parsed.data.accepted);
  const savedMrrCents = calculateSavedMrrCents({
    mrrCents: existing.mrr_cents,
    offerType: matchedRule.offer_type,
    accepted: parsed.data.accepted,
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

  return NextResponse.json(
    {
      session: updated,
      action: stripeAction,
    },
    { headers: CORS_HEADERS }
  );
}
