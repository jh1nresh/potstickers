import { NextRequest, NextResponse } from "next/server";
import { rotateProjectApiKey } from "@/lib/db";
import { requireAdmin } from "@/lib/http";

export async function POST(req: NextRequest) {
  const auth = requireAdmin(req);
  if ("response" in auth) return auth.response;
  const rotated = rotateProjectApiKey(auth.project.id);
  return NextResponse.json({
    rotated: true,
    secretKey: rotated.rawSecretKey,
    apiKeyPrefix: rotated.prefix,
    publicKey: rotated.publicKey,
    warning: "Copy your new secret API key now. It is stored hashed and will not be displayed again.",
  });
}
