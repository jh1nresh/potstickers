import { NextRequest, NextResponse } from "next/server";
import { getDefaultProject } from "@/lib/db";
import {
  type NormalizedStripeEvent,
  processStripeWebhookEvent,
} from "@/lib/dunning";
import { verifyStripeWebhookSignature } from "@/lib/stripe";

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signatureHeader = req.headers.get("stripe-signature");
  const project = getDefaultProject();
  const webhookSecret =
    process.env.STRIPE_WEBHOOK_SECRET?.trim() || project.webhook_secret;

  const verification = verifyStripeWebhookSignature(
    rawBody,
    signatureHeader,
    webhookSecret
  );

  if (!verification.valid) {
    return NextResponse.json(
      {
        error: "Webhook signature verification failed",
        reason: verification.reason,
      },
      { status: 400 }
    );
  }

  let event: NormalizedStripeEvent;
  try {
    const parsed = JSON.parse(rawBody) as Partial<NormalizedStripeEvent>;
    if (
      !parsed ||
      typeof parsed.id !== "string" ||
      !parsed.id.trim() ||
      typeof parsed.type !== "string" ||
      !parsed.type.trim() ||
      !parsed.data ||
      typeof parsed.data.object !== "object" ||
      parsed.data.object === null
    ) {
      return NextResponse.json(
        { error: "Invalid Stripe event payload shape" },
        { status: 400 }
      );
    }
    event = {
      id: parsed.id.trim(),
      type: parsed.type.trim(),
      data: { object: parsed.data.object },
    };
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const result = await processStripeWebhookEvent(project.id, event);
  return NextResponse.json({
    received: true,
    ...result,
  });
}
