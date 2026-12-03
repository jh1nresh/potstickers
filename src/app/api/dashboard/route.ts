import { NextRequest, NextResponse } from "next/server";
import { authenticateAdminRequest } from "@/lib/auth";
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
import { isStripeLiveConfigured } from "@/lib/stripe";
import { getEnterpriseLicenseStatus } from "@ee/license";

export async function GET(req: NextRequest) {
  const auth = authenticateAdminRequest(req);
  if (!auth.ok || !auth.project) {
    return NextResponse.json(
      { error: auth.error || "Unauthorized" },
      { status: auth.status || 401 }
    );
  }

  const project = auth.project;
  const metrics = getDashboardMetrics(project.id);
  const offerRules = listOfferRules(project.id);
  const sessions = listCancelSessions(project.id, 40);
  const dunningRules = listDunningRules(project.id);
  const dunningCases = listDunningCases(project.id, 30);
  const webhookEvents = listWebhookEvents(project.id, 30);
  const emailOutbox = listEmailOutbox(project.id, 30);

  return NextResponse.json({
    project: {
      id: project.id,
      name: project.name,
      apiKeyPrefix: project.api_key_prefix,
      publicKey: project.public_key,
      webhookSecretPrefix: `${(process.env.STRIPE_WEBHOOK_SECRET?.trim() || project.webhook_secret).slice(0, 14)}...`,
      brandColor: project.brand_color,
      createdAt: project.created_at,
    },
    metrics,
    offerRules,
    sessions,
    dunningRules,
    dunningCases,
    webhookEvents,
    emailOutbox,
    runtime: {
      stripeMode: isStripeLiveConfigured() ? "live" : "simulated",
      mailProvider: process.env.RESEND_API_KEY?.trim()
        ? "resend"
        : process.env.SMTP_HOST?.trim()
          ? "smtp"
          : "local_outbox",
      database: detectDatabaseRuntime(),
      enterprise: getEnterpriseLicenseStatus(),
    },
  });
}
