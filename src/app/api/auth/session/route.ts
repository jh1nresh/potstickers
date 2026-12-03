import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  authenticateAdminRequest,
  signSessionToken,
  timingSafeEqualHex,
} from "@/lib/auth";
import { getDefaultProject, hashSecret } from "@/lib/db";

export async function GET(req: NextRequest) {
  const auth = authenticateAdminRequest(req);
  const project = getDefaultProject();
  const requiresToken = Boolean(process.env.POTSTICKERS_ADMIN_TOKEN?.trim());

  return NextResponse.json({
    authenticated: auth.ok,
    requiresToken,
    projectName: project.name,
  });
}

export async function POST(req: NextRequest) {
  const project = getDefaultProject();
  const envAdminToken = process.env.POTSTICKERS_ADMIN_TOKEN?.trim();

  if (envAdminToken) {
    let body: { token?: string } = {};
    try {
      body = (await req.json()) as { token?: string };
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    const supplied = body.token?.trim() || "";
    if (!supplied) {
      return NextResponse.json({ error: "Admin token is required" }, { status: 401 });
    }
    const providedHash = hashSecret(supplied);
    const validEnv = timingSafeEqualHex(providedHash, hashSecret(envAdminToken));
    const validProject = timingSafeEqualHex(providedHash, project.api_key_hash);
    if (!validEnv && !validProject) {
      return NextResponse.json({ error: "Invalid admin token" }, { status: 401 });
    }
  }

  const sessionToken = signSessionToken(project.id);
  const res = NextResponse.json({
    authenticated: true,
    projectId: project.id,
    projectName: project.name,
  });
  res.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://"),
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
