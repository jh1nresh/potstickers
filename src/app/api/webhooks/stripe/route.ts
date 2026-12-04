import { NextRequest, NextResponse } from "next/server";
import { getDefaultProject } from "@/lib/db";
import { type NormalizedStripeEvent, processStripeWebhookEvent } from "@/lib/dunning";
import { verifyStripeWebhookSignature } from "@/lib/stripe";

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const project = getDefaultProject();
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim() || project.webhook_secret;
  const verification = verifyStripeWebhookSignature(rawBody, req.headers.get("stripe-signature"), secret);
  if (!verification.valid) {
    return NextResponse.json({ error: "Webhook signature verification failed", reason: verification.reason }, { status: 400 });
  }

  let event: NormalizedStripeEvent;
  try {
    const p = JSON.parse(rawBody) as Partial<NormalizedStripeEvent>;
    if (!p || typeof p.id !== "string" || !p.id.trim() || typeof p.type !== "string" || !p.type.trim() || !p.data || typeof p.data.object !== "object" || p.data.object === null) {
      return NextResponse.json({ error: "Invalid Stripe event payload shape" }, { status: 400 });
    }
    event = { id: p.id.trim(), type: p.type.trim(), data: { object: p.data.object } };
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  return NextResponse.json({ received: true, ...(await processStripeWebhookEvent(project.id, event)) });
}
