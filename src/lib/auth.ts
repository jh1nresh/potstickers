import crypto from "crypto";
import { NextRequest } from "next/server";
import {
  getDefaultProject,
  getProjectByApiKeyHash,
  getProjectById,
  getProjectByPublicKey,
  hashSecret,
} from "./db";
import type { ProjectRecord } from "./types";

export const SESSION_COOKIE_NAME = "potstickers_session";

const getSessionSecret = (): string =>
  process.env.POTSTICKERS_SESSION_SECRET?.trim() || "potstickers-local-dev-session-secret-change-in-prod";

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export function signSessionToken(projectId: string, issuedAtSec = Math.floor(Date.now() / 1000)): string {
  const payload = `${projectId}.${issuedAtSec}`;
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined | null,
  maxAgeSeconds = 60 * 60 * 24 * 7,
  nowSec = Math.floor(Date.now() / 1000)
): { valid: true; projectId: string } | { valid: false } {
  if (!token) return { valid: false };
  const parts = token.split(".");
  if (parts.length !== 3) return { valid: false };
  const [projectId, issuedStr, sig] = parts;
  if (!projectId || !/^\d+$/.test(issuedStr) || !/^[a-f0-9]{64}$/i.test(sig)) return { valid: false };

  const issuedAt = Number(issuedStr);
  if (!Number.isSafeInteger(issuedAt) || nowSec - issuedAt > maxAgeSeconds || issuedAt > nowSec + 60) {
    return { valid: false };
  }

  const expected = crypto.createHmac("sha256", getSessionSecret()).update(`${projectId}.${issuedStr}`).digest("hex");
  return timingSafeEqualHex(sig.toLowerCase(), expected) ? { valid: true, projectId } : { valid: false };
}

export function extractBearerOrApiKey(req: NextRequest): string | null {
  const auth = req.headers.get("authorization");
  if (auth && auth.toLowerCase().startsWith("bearer ")) {
    const token = auth.slice(7).trim();
    if (token) return token;
  }
  return req.headers.get("x-api-key")?.trim() || null;
}

export interface AuthResult {
  ok: boolean;
  project?: ProjectRecord;
  error?: string;
  status?: number;
}

export function authenticateAdminRequest(req: NextRequest): AuthResult {
  const providedKey = extractBearerOrApiKey(req);
  if (providedKey) {
    // Publishable keys must never authenticate admin endpoints
    if (providedKey.startsWith("pk_")) {
      return { ok: false, status: 401, error: "Publishable key cannot access admin endpoints" };
    }
    const providedHash = hashSecret(providedKey);
    const matchedProject = getProjectByApiKeyHash(providedHash);
    if (matchedProject && timingSafeEqualHex(providedHash, matchedProject.api_key_hash)) {
      return { ok: true, project: matchedProject };
    }
    const envAdminToken = process.env.POTSTICKERS_ADMIN_TOKEN?.trim();
    if (envAdminToken && timingSafeEqualHex(providedHash, hashSecret(envAdminToken))) {
      return { ok: true, project: getDefaultProject() };
    }
    return { ok: false, status: 401, error: "Invalid API key" };
  }

  const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (cookieToken) {
    const verified = verifySessionToken(cookieToken);
    if (verified.valid) {
      const project = getProjectById(verified.projectId);
      if (project) return { ok: true, project };
    }
    return { ok: false, status: 401, error: "Invalid or expired session cookie" };
  }

  return {
    ok: false,
    status: 401,
    error: "Authentication required. Provide Authorization: Bearer <api_key> or a valid dashboard session.",
  };
}

export function authenticatePublicWidgetKey(key: string | null | undefined): AuthResult {
  const trimmed = key?.trim();
  if (!trimmed) return { ok: false, status: 401, error: "Missing publishable widget key" };
  const project = getProjectByPublicKey(trimmed);
  if (!project) return { ok: false, status: 401, error: "Invalid publishable widget key" };
  return { ok: true, project };
}
