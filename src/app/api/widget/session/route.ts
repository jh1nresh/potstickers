import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticatePublicWidgetKey } from "@/lib/auth";
import { createCancelSession, listOfferRules } from "@/lib/db";
import { EXIT_REASON_CODES, selectOfferRule } from "@/lib/retention";
import type { ExitReasonCode } from "@/lib/types";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-potstickers-key",
};

const createSessionSchema = z.object({
  apiKey: z.string().min(1).optional(),
  customerId: z.string().min(1).max(120).default("cus_demo_visitor"),
  customerEmail: z.string().email().max(200),
  subscriptionId: z.string().min(1).max(120).default("sub_demo_plan"),
  planName: z.string().min(1).max(120).default("Growth Plan"),
  mrrCents: z.number().int().min(0).max(100_000_000).default(9900),
  reasonCode: z.enum(EXIT_REASON_CODES as [ExitReasonCode, ...ExitReasonCode[]]),
  reasonNote: z.string().max(1000).default(""),
});

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const parsed = createSessionSchema.safeParse(rawBody);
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

  const rules = listOfferRules(auth.project.id);
  const matchedOffer = selectOfferRule(rules, parsed.data.reasonCode);

  const session = createCancelSession({
    project_id: auth.project.id,
    customer_id: parsed.data.customerId.trim(),
    customer_email: parsed.data.customerEmail.trim().toLowerCase(),
    subscription_id: parsed.data.subscriptionId.trim(),
    plan_name: parsed.data.planName.trim(),
    mrr_cents: parsed.data.mrrCents,
    reason_code: parsed.data.reasonCode,
    reason_note: parsed.data.reasonNote.trim(),
    offered_rule_id: matchedOffer.id === "fallback-rule" ? null : matchedOffer.id,
    offer_type: matchedOffer.offer_type,
  });

  return NextResponse.json(
    {
      session,
      offer: matchedOffer,
    },
    { status: 201, headers: CORS_HEADERS }
  );
}
