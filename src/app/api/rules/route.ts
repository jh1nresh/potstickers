import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { listOfferRules, upsertOfferRule } from "@/lib/db";
import { parseJsonBody, requireAdmin } from "@/lib/http";
import { EXIT_REASON_CODES, clampDiscountPercent, clampDurationMonths, clampPauseMonths, getExitReasonLabel } from "@/lib/retention";
import type { ExitReasonCode } from "@/lib/types";

const ruleSchema = z.object({
  reason_code: z.enum(EXIT_REASON_CODES as [ExitReasonCode, ...ExitReasonCode[]]),
  reason_label: z.string().min(2).max(160).optional(),
  offer_type: z.enum(["discount", "pause", "downgrade", "feedback"]),
  headline: z.string().min(4).max(180),
  description: z.string().min(4).max(500),
  cta_label: z.string().min(2).max(80),
  discount_percent: z.number().int().min(0).max(95).default(0),
  duration_months: z.number().int().min(0).max(24).default(0),
  pause_months: z.number().int().min(0).max(6).default(0),
  downgrade_plan_name: z.string().max(100).default(""),
  downgrade_price_cents: z.number().int().min(0).max(10_000_000).default(0),
  active: z.boolean().default(true),
  priority: z.number().int().min(1).max(100).optional(),
});

export async function GET(req: NextRequest) {
  const auth = requireAdmin(req);
  if ("response" in auth) return auth.response;
  return NextResponse.json({ rules: listOfferRules(auth.project.id) });
}

export async function PUT(req: NextRequest) {
  const auth = requireAdmin(req);
  if ("response" in auth) return auth.response;

  const body = await parseJsonBody(req, ruleSchema);
  if ("response" in body) return body.response;
  const d = body.data;
  const hasDiscount = d.offer_type === "discount" || d.offer_type === "feedback";

  const rule = upsertOfferRule(auth.project.id, {
    reason_code: d.reason_code,
    reason_label: d.reason_label?.trim() || getExitReasonLabel(d.reason_code),
    offer_type: d.offer_type,
    headline: d.headline.trim(),
    description: d.description.trim(),
    cta_label: d.cta_label.trim(),
    discount_percent: hasDiscount ? clampDiscountPercent(d.discount_percent) : 0,
    duration_months: hasDiscount ? clampDurationMonths(d.duration_months || 1) : 0,
    pause_months: d.offer_type === "pause" ? clampPauseMonths(d.pause_months || 1) : 0,
    downgrade_plan_name: d.offer_type === "downgrade" ? d.downgrade_plan_name.trim() : "",
    downgrade_price_cents: d.offer_type === "downgrade" ? d.downgrade_price_cents : 0,
    active: d.active,
    priority: d.priority,
  });
  return NextResponse.json({ rule });
}
