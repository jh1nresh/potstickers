import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { type NormalizedStripeEvent, processStripeWebhookEvent } from "@/lib/dunning";
import { parseJsonBody, requireAdmin } from "@/lib/http";
import { createStripeSignatureHeader, verifyStripeWebhookSignature } from "@/lib/stripe";

const simulateSchema = z.object({
  eventType: z.enum(["invoice.payment_failed", "invoice.paid", "customer.subscription.deleted"]),
  eventId: z.string().min(3).max(120).optional(),
  invoiceId: z.string().min(3).max(120).optional(),
  customerId: z.string().min(3).max(120).optional(),
  subscriptionId: z.string().min(3).max(120).optional(),
  customerEmail: z.string().email().optional(),
  amountCents: z.number().int().min(100).max(100_000_000).optional(),
  failureReason: z.string().max(100).optional(),
});

export async function POST(req: NextRequest) {
  const auth = requireAdmin(req);
  if ("response" in auth) return auth.response;
  const body = await parseJsonBody(req, simulateSchema);
  if ("response" in body) return body.response;
  const d = body.data;

  const suffix = crypto.randomBytes(4).toString("hex");
  const eventId = d.eventId?.trim() || `evt_sim_${suffix}`;
  const invoiceId = d.invoiceId?.trim() || `in_sim_${suffix}`;
  const customerId = d.customerId?.trim() || `cus_sim_${suffix}`;
  const subscriptionId = d.subscriptionId?.trim() || `sub_sim_${suffix}`;
  const customerEmail = d.customerEmail?.trim() || `billing+${suffix}@acme-demo.io`;
  const amountCents = d.amountCents ?? 14900;

  const event: NormalizedStripeEvent =
    d.eventType === "customer.subscription.deleted"
      ? { id: eventId, type: d.eventType, data: { object: { id: subscriptionId, customer: customerId, latest_invoice: invoiceId, metadata: { customer_email: customerEmail } } } }
      : {
          id: eventId,
          type: d.eventType,
          data: {
            object: {
              id: invoiceId,
              customer: customerId,
              subscription: subscriptionId,
              customer_email: customerEmail,
              amount_due: amountCents,
              amount_paid: d.eventType === "invoice.paid" ? amountCents : 0,
              currency: "usd",
              failure_reason: d.failureReason || "insufficient_funds",
            },
          },
        };

  const payloadString = JSON.stringify(event);
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim() || auth.project.webhook_secret;
  const sigHeader = createStripeSignatureHeader(payloadString, secret);
  const verified = verifyStripeWebhookSignature(payloadString, sigHeader, secret);
  if (!verified.valid) {
    return NextResponse.json({ error: "Internal signature check failed", reason: verified.reason }, { status: 500 });
  }

  return NextResponse.json({
    simulated: true,
    signatureVerified: true,
    signatureHeaderPreview: `${sigHeader.slice(0, 32)}...`,
    invoiceId,
    customerId,
    subscriptionId,
    customerEmail,
    amountCents,
    result: await processStripeWebhookEvent(auth.project.id, event),
  });
}
