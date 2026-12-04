import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticatePublicWidgetKey } from "@/lib/auth";
import { createCancelSession, listOfferRules } from "@/lib/db";
import { parseJsonBody, widgetCorsHeaders } from "@/lib/http";
import { EXIT_REASON_CODES, selectOfferRule } from "@/lib/retention";
import type { ExitReasonCode } from "@/lib/types";

const CORS = widgetCorsHeaders("POST");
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
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function POST(req: NextRequest) {
  const body = await parseJsonBody(req, createSessionSchema, CORS);
  if ("response" in body) return body.response;

  const auth = authenticatePublicWidgetKey(req.headers.get("x-potstickers-key") ?? body.data.apiKey);
  if (!auth.ok || !auth.project) {
    return NextResponse.json({ error: auth.error || "Unauthorized" }, { status: auth.status || 401, headers: CORS });
  }

  const d = body.data;
  const matchedOffer = selectOfferRule(listOfferRules(auth.project.id), d.reasonCode);
  const session = createCancelSession({
    project_id: auth.project.id,
    customer_id: d.customerId.trim(),
    customer_email: d.customerEmail.trim().toLowerCase(),
    subscription_id: d.subscriptionId.trim(),
    plan_name: d.planName.trim(),
    mrr_cents: d.mrrCents,
    reason_code: d.reasonCode,
    reason_note: d.reasonNote.trim(),
    offered_rule_id: matchedOffer.id === "fallback-rule" ? null : matchedOffer.id,
    offer_type: matchedOffer.offer_type,
  });

  return NextResponse.json({ session, offer: matchedOffer }, { status: 201, headers: CORS });
}
