import { NextRequest, NextResponse } from "next/server";
import {
  getDashboardMetrics,
  listCancelSessions,
  listDunningCases,
  listDunningRules,
  listEmailOutbox,
  listOfferRules,
  listWebhookEvents,
} from "@/lib/db";
import { detectDatabaseRuntime } from "@/lib/db-adapter";
import { requireAdmin } from "@/lib/http";
import { isStripeLiveConfigured } from "@/lib/stripe";
import { getEnterpriseLicenseStatus } from "@ee/license";

export async function GET(req: NextRequest) {
  const auth = requireAdmin(req);
  if ("response" in auth) return auth.response;
  const p = auth.project;

  return NextResponse.json({
    project: {
      id: p.id,
      name: p.name,
      apiKeyPrefix: p.api_key_prefix,
      publicKey: p.public_key,
      webhookSecretPrefix: `${(process.env.STRIPE_WEBHOOK_SECRET?.trim() || p.webhook_secret).slice(0, 14)}...`,
      brandColor: p.brand_color,
      createdAt: p.created_at,
    },
    metrics: getDashboardMetrics(p.id),
    offerRules: listOfferRules(p.id),
    sessions: listCancelSessions(p.id, 40),
    dunningRules: listDunningRules(p.id),
    dunningCases: listDunningCases(p.id, 30),
    webhookEvents: listWebhookEvents(p.id, 30),
    emailOutbox: listEmailOutbox(p.id, 30),
    runtime: {
      stripeMode: isStripeLiveConfigured() ? "live" : "simulated",
      mailProvider: process.env.RESEND_API_KEY?.trim() ? "resend" : process.env.SMTP_HOST?.trim() ? "smtp" : "local_outbox",
      database: detectDatabaseRuntime(),
      enterprise: getEnterpriseLicenseStatus(),
    },
  });
}
