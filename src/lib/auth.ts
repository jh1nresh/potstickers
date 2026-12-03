import crypto from "crypto";
import { NextRequest } from "next/server";
import {
  getDefaultProject,
  getProjectByPublicKey,
  hashSecret,
} from "./db";
import type { ProjectRecord } from "./types";

export const SESSION_COOKIE_NAME = "potstickers_session";

function getSessionSecret(): string {
  return (
    process.env.POTSTICKERS_SESSION_SECRET?.trim() ||
    "potstickers-local-dev-session-secret-change-in-prod"
  );
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signSessionToken(projectId: string, issuedAtSec = Math.floor(Date.now() / 1000)): string {
  const payload = `${projectId}.${issuedAtSec}`;
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined | null,
  maxAgeSeconds = 60 * 60 * 24 * 7
): { valid: true; projectId: string } | { valid: false } {
  if (!token) return { valid: false };
  const parts = token.split(".");
  if (parts.length !== 3) return { valid: false };
  const [projectId, issuedStr, sig] = parts;
  const issuedAt = Number(issuedStr);
  if (!projectId || !Number.isFinite(issuedAt) || !sig) return { valid: false };

  const nowSec = Math.floor(Date.now() / 1000);
  if (nowSec - issuedAt > maxAgeSeconds || issuedAt > nowSec + 60) {
    return { valid: false };
  }

  const expected = crypto
    .createHmac("sha256", getSessionSecret())
    .update(`${projectId}.${issuedAt}`)
    .digest("hex");

  if (!timingSafeEqualHex(sig, expected)) {
    return { valid: false };
  }
  return { valid: true, projectId };
}

export function extractBearerOrApiKey(req: NextRequest): string | null {
  const authHeader = req.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const apiKeyHeader = req.headers.get("x-api-key")?.trim();
  if (apiKeyHeader) return apiKeyHeader;
  return null;
}

export interface AuthResult {
  ok: boolean;
  project?: ProjectRecord;
  error?: string;
  status?: number;
}

/**
 * Authenticates admin/dashboard management API requests.
 * Accepts:
 *  1) Authorization: Bearer <sk_live_...> or x-api-key: <sk_live_...> matching project.api_key_hash
 *  2) Signed HttpOnly session cookie `potstickers_session`
 * Rejects missing, invalid, or tampered credentials with 401.
 */
export function authenticateAdminRequest(req: NextRequest): AuthResult {
  const project = getDefaultProject();
  const providedKey = extractBearerOrApiKey(req);

  if (providedKey) {
    const providedHash = hashSecret(providedKey);
    const envAdminToken = process.env.POTSTICKERS_ADMIN_TOKEN?.trim();
    const matchesProjectKey = timingSafeEqualHex(providedHash, project.api_key_hash);
    const matchesEnvAdmin =
      Boolean(envAdminToken) && timingSafeEqualHex(providedHash, hashSecret(envAdminToken!));

    if (matchesProjectKey || matchesEnvAdmin) {
      return { ok: true, project };
    }
    return { ok: false, status: 401, error: "Invalid API key" };
  }

  const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (cookieToken) {
    const verified = verifySessionToken(cookieToken);
    if (verified.valid && verified.projectId === project.id) {
      return { ok: true, project };
    }
    return { ok: false, status: 401, error: "Invalid or expired session cookie" };
  }

  return {
    ok: false,
    status: 401,
    error: "Authentication required. Provide Authorization: Bearer <api_key> or a valid dashboard session.",
  };
}

/**
 * Authenticates public drop-in widget endpoints using publishable key (`pk_...`).
 * Accepts `x-potstickers-key` header, `key` query param, or explicit key string.
 */
export function authenticatePublicWidgetKey(key: string | null | undefined): AuthResult {
  const trimmed = key?.trim();
  if (!trimmed) {
    return { ok: false, status: 401, error: "Missing publishable widget key" };
  }
  const project = getProjectByPublicKey(trimmed);
  if (!project) {
    return { ok: false, status: 401, error: "Invalid publishable widget key" };
  }
  return { ok: true, project };
}
