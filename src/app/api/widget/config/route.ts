import { NextRequest, NextResponse } from "next/server";
import { authenticatePublicWidgetKey } from "@/lib/auth";
import { listOfferRules } from "@/lib/db";
import { EXIT_REASONS } from "@/lib/retention";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-potstickers-key",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(req: NextRequest) {
  const key =
    req.headers.get("x-potstickers-key") ?? req.nextUrl.searchParams.get("key");
  const auth = authenticatePublicWidgetKey(key);
  if (!auth.ok || !auth.project) {
    return NextResponse.json(
      { error: auth.error || "Unauthorized" },
      { status: auth.status || 401, headers: CORS_HEADERS }
    );
  }

  const rules = listOfferRules(auth.project.id).filter((r) => r.active);

  return NextResponse.json(
    {
      project: {
        id: auth.project.id,
        name: auth.project.name,
        brandColor: auth.project.brand_color,
      },
      reasons: EXIT_REASONS,
      rules,
    },
    { headers: CORS_HEADERS }
  );
}
