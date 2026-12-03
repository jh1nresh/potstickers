import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticateAdminRequest } from "@/lib/auth";
import {
  type NormalizedStripeEvent,
  processStripeWebhookEvent,
} from "@/lib/dunning";
import {
  createStripeSignatureHeader,
  verifyStripeWebhookSignature,
} from "@/lib/stripe";

const simulateSchema = z.object({
  eventType: z.enum([
    "invoice.payment_failed",
    "invoice.paid",
    "customer.subscription.deleted",
  ]),
  eventId: z.string().min(3).max(120).optional(),
  invoiceId: z.string().min(3).max(120).optional(),
  customerId: z.string().min(3).max(120).optional(),
  subscriptionId: z.string().min(3).max(120).optional(),
  customerEmail: z.string().email().optional(),
  amountCents: z.number().int().min(100).max(100_000_000).optional(),
  failureReason: z.string().max(100).optional(),
});

export async function POST(req: NextRequest) {
  const auth = authenticateAdminRequest(req);
  if (!auth.ok || !auth.project) {
    return NextResponse.json(
      { error: auth.error || "Unauthorized" },
      { status: auth.status || 401 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = simulateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const suffix = crypto.randomBytes(4).toString("hex");
  const eventId = parsed.data.eventId?.trim() || `evt_sim_${suffix}`;
  const invoiceId = parsed.data.invoiceId?.trim() || `in_sim_${suffix}`;
  const customerId = parsed.data.customerId?.trim() || `cus_sim_${suffix}`;
  const subscriptionId = parsed.data.subscriptionId?.trim() || `sub_sim_${suffix}`;
  const customerEmail = parsed.data.customerEmail?.trim() || `billing+${suffix}@acme-demo.io`;
  const amountCents = parsed.data.amountCents ?? 14900;

  const event: NormalizedStripeEvent =
    parsed.data.eventType === "customer.subscription.deleted"
      ? {
          id: eventId,
          type: parsed.data.eventType,
          data: {
            object: {
              id: subscriptionId,
              customer: customerId,
              latest_invoice: invoiceId,
              metadata: { customer_email: customerEmail },
            },
          },
        }
      : {
          id: eventId,
          type: parsed.data.eventType,
          data: {
            object: {
              id: invoiceId,
              customer: customerId,
              subscription: subscriptionId,
              customer_email: customerEmail,
              amount_due: amountCents,
              amount_paid: parsed.data.eventType === "invoice.paid" ? amountCents : 0,
              currency: "usd",
              failure_reason: parsed.data.failureReason || "insufficient_funds",
            },
          },
        };

  const payloadString = JSON.stringify(event);
  const secret =
    process.env.STRIPE_WEBHOOK_SECRET?.trim() || auth.project.webhook_secret;
  const sigHeader = createStripeSignatureHeader(payloadString, secret);
  const verified = verifyStripeWebhookSignature(payloadString, sigHeader, secret);

  if (!verified.valid) {
    return NextResponse.json(
      { error: "Internal signature check failed", reason: verified.reason },
      { status: 500 }
    );
  }

  const result = await processStripeWebhookEvent(auth.project.id, event);
  return NextResponse.json({
    simulated: true,
    signatureVerified: true,
    signatureHeaderPreview: `${sigHeader.slice(0, 32)}...`,
    invoiceId,
    customerId,
    subscriptionId,
    customerEmail,
    amountCents,
    result,
  });
}
