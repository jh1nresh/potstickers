import { NextRequest, NextResponse } from "next/server";
import { advanceDunningCaseStep } from "@/lib/dunning";
import { requireAdmin } from "@/lib/http";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = requireAdmin(req);
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const result = await advanceDunningCaseStep(auth.project.id, id);
  return result.ok ? NextResponse.json(result) : NextResponse.json({ error: result.message }, { status: 400 });
}
