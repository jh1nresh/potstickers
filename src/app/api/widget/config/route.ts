import { NextRequest, NextResponse } from "next/server";
import { authenticatePublicWidgetKey } from "@/lib/auth";
import { listOfferRules } from "@/lib/db";
import { widgetCorsHeaders } from "@/lib/http";
import { EXIT_REASONS } from "@/lib/retention";

const CORS = widgetCorsHeaders("GET");

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function GET(req: NextRequest) {
  const key = req.headers.get("x-potstickers-key") ?? req.nextUrl.searchParams.get("key");
  const auth = authenticatePublicWidgetKey(key);
  if (!auth.ok || !auth.project) {
    return NextResponse.json({ error: auth.error || "Unauthorized" }, { status: auth.status || 401, headers: CORS });
  }

  return NextResponse.json(
    {
      project: { id: auth.project.id, name: auth.project.name, brandColor: auth.project.brand_color },
      reasons: EXIT_REASONS,
      rules: listOfferRules(auth.project.id).filter((r) => r.active),
    },
    { headers: { ...CORS, "Cache-Control": "private, max-age=15, stale-while-revalidate=60" } }
  );
}
