import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticateAdminRequest } from "@/lib/auth";
import { listDunningRules, updateDunningRule } from "@/lib/db";

const updateSchema = z.object({
  step_number: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  delay_days: z.number().int().min(0).max(30),
  subject: z.string().min(3).max(200),
  body_template: z.string().min(10).max(3000),
  active: z.boolean(),
});

export async function GET(req: NextRequest) {
  const auth = authenticateAdminRequest(req);
  if (!auth.ok || !auth.project) {
    return NextResponse.json(
      { error: auth.error || "Unauthorized" },
      { status: auth.status || 401 }
    );
  }
  return NextResponse.json({ rules: listDunningRules(auth.project.id) });
}

export async function PUT(req: NextRequest) {
  const auth = authenticateAdminRequest(req);
  if (!auth.ok || !auth.project) {
    return NextResponse.json(
      { error: auth.error || "Unauthorized" },
      { status: auth.status || 401 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const updated = updateDunningRule(auth.project.id, parsed.data);
  return NextResponse.json({ rule: updated });
}
