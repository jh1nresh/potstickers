import { NextRequest, NextResponse } from "next/server";
import { authenticateAdminRequest } from "@/lib/auth";
import { advanceDunningCaseStep } from "@/lib/dunning";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = authenticateAdminRequest(req);
  if (!auth.ok || !auth.project) {
    return NextResponse.json(
      { error: auth.error || "Unauthorized" },
      { status: auth.status || 401 }
    );
  }

  const { id } = await context.params;
  const result = await advanceDunningCaseStep(auth.project.id, id);
  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: 400 });
  }
  return NextResponse.json(result);
}
