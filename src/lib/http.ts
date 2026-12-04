import { NextRequest, NextResponse } from "next/server";
import type { ZodTypeAny, infer as ZodInfer } from "zod";
import { authenticateAdminRequest } from "./auth";
import type { ProjectRecord } from "./types";

export function widgetCorsHeaders(methods: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": `${methods}, OPTIONS`,
    "Access-Control-Allow-Headers": "Content-Type, x-potstickers-key",
  };
}

export function requireAdmin(req: NextRequest): { project: ProjectRecord } | { response: NextResponse } {
  const auth = authenticateAdminRequest(req);
  if (!auth.ok || !auth.project) {
    return { response: NextResponse.json({ error: auth.error || "Unauthorized" }, { status: auth.status || 401 }) };
  }
  return { project: auth.project };
}

export async function parseJsonBody<S extends ZodTypeAny>(
  req: NextRequest,
  schema: S,
  headers?: Record<string, string>
): Promise<{ data: ZodInfer<S> } | { response: NextResponse }> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return { response: NextResponse.json({ error: "Invalid JSON payload" }, { status: 400, headers }) };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      response: NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400, headers }
      ),
    };
  }
  return { data: parsed.data };
}
