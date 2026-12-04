import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { listDunningRules, updateDunningRule } from "@/lib/db";
import { parseJsonBody, requireAdmin } from "@/lib/http";

const updateSchema = z.object({
  step_number: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  delay_days: z.number().int().min(0).max(30),
  subject: z.string().min(3).max(200),
  body_template: z.string().min(10).max(3000),
  active: z.boolean(),
});

export async function GET(req: NextRequest) {
  const auth = requireAdmin(req);
  if ("response" in auth) return auth.response;
  return NextResponse.json({ rules: listDunningRules(auth.project.id) });
}

export async function PUT(req: NextRequest) {
  const auth = requireAdmin(req);
  if ("response" in auth) return auth.response;
  const body = await parseJsonBody(req, updateSchema);
  if ("response" in body) return body.response;
  return NextResponse.json({ rule: updateDunningRule(auth.project.id, body.data) });
}
