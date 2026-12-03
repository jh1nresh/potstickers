import { NextRequest, NextResponse } from "next/server";
import { authenticateAdminRequest } from "@/lib/auth";
import { rotateProjectApiKey } from "@/lib/db";

export async function POST(req: NextRequest) {
  const auth = authenticateAdminRequest(req);
  if (!auth.ok || !auth.project) {
    return NextResponse.json(
      { error: auth.error || "Unauthorized" },
      { status: auth.status || 401 }
    );
  }

  const rotated = rotateProjectApiKey(auth.project.id);
  return NextResponse.json({
    rotated: true,
    secretKey: rotated.rawSecretKey,
    apiKeyPrefix: rotated.prefix,
    publicKey: rotated.publicKey,
    warning: "Copy your new secret API key now. It is stored hashed and will not be displayed again.",
  });
}
