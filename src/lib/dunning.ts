import crypto from "crypto";
import { getDb, getDefaultProject, listDunningRules } from "./db";
import { sendDunningEmail } from "./mailer";
import { formatCurrencyCents, renderDunningTemplate } from "./retention";
import type { DunningCase } from "./types";

export interface NormalizedStripeEvent {
  id: string;
  type: string;
  data: {
    object: Record<string, unknown>;
  };
}

export interface WebhookProcessResult {
  duplicate: boolean;
  processed: boolean;
  eventId: string;
  eventType: string;
  action: string;
  dunningCaseId?: string;
  emailSent?: boolean;
  recoveredAmountCents?: number;
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function num(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.round(value)) : fallback;
}

function getAppUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3101";
}

/**
 * Idempotent Stripe webhook processor.
 * Guarantees:
 *  - Replaying the same Stripe `event.id` is strictly a no-op (zero duplicate emails, zero double-counted revenue).
 *  - Handles `invoice.payment_failed`, `invoice.paid`, and `customer.subscription.deleted`.
 */
export async function processStripeWebhookEvent(
  projectId: string,
  event: NormalizedStripeEvent
): Promise<WebhookProcessResult> {
  const db = getDb();
  const now = new Date().toISOString();
  const obj = event.data?.object ?? {};

  const stripeCustomerId = str(obj.customer);
  const stripeInvoiceId =
    event.type.startsWith("invoice.") ? str(obj.id) : str(obj.latest_invoice);
  const stripeSubscriptionId =
    event.type.startsWith("customer.subscription.")
      ? str(obj.id)
      : str(obj.subscription);
  const amountCents = num(obj.amount_due ?? obj.amount_paid ?? obj.total);
  const currency = str(obj.currency, "usd");
  const customerEmail = str(
    obj.customer_email ??
      (obj.metadata && typeof obj.metadata === "object"
        ? (obj.metadata as Record<string, unknown>).customer_email
        : undefined),
    "customer@example.com"
  );

  // Atomic idempotency gate: INSERT OR IGNORE into webhook_events keyed by event_id
  const insertResult = db
    .prepare(
      `INSERT OR IGNORE INTO webhook_events (
        event_id, project_id, event_type, stripe_customer_id, stripe_invoice_id,
        stripe_subscription_id, amount_cents, status, payload_json, processed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'processed', ?, ?)`
    )
    .run(
      event.id,
      projectId,
      event.type,
      stripeCustomerId,
      stripeInvoiceId,
      stripeSubscriptionId,
      amountCents,
      JSON.stringify(event),
      now
    );

  if (insertResult.changes === 0) {
    return {
      duplicate: true,
      processed: false,
      eventId: event.id,
      eventType: event.type,
      action: "duplicate_ignored",
    };
  }

  const project = getDefaultProject();

  if (event.type === "invoice.payment_failed") {
    const invoiceKey = stripeInvoiceId || `in_auto_${event.id}`;
    const failureReason = str(
      obj.last_finalization_error && typeof obj.last_finalization_error === "object"
        ? (obj.last_finalization_error as Record<string, unknown>).code
        : obj.failure_reason,
      "card_declined"
    );

    let dunningCase = db
      .prepare(
        "SELECT * FROM dunning_cases WHERE project_id = ? AND stripe_invoice_id = ?"
      )
      .get(projectId, invoiceKey) as DunningCase | undefined;

    if (!dunningCase) {
      const caseId = `dcase_${crypto.randomBytes(6).toString("hex")}`;
      db.prepare(
        `INSERT INTO dunning_cases (
          id, project_id, stripe_invoice_id, stripe_customer_id, stripe_subscription_id,
          customer_email, amount_cents, currency, status, current_step, failure_reason,
          opened_at, recovered_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', 0, ?, ?, NULL, ?)`
      ).run(
        caseId,
        projectId,
        invoiceKey,
        stripeCustomerId || "cus_unknown",
        stripeSubscriptionId,
        customerEmail,
        amountCents,
        currency,
        failureReason,
        now,
        now
      );
      dunningCase = db
        .prepare("SELECT * FROM dunning_cases WHERE id = ?")
        .get(caseId) as unknown as DunningCase;
    }

    // Trigger Step 1 (Day 0) dunning email if active and not yet sent
    const rules = listDunningRules(projectId);
    const step1 = rules.find((r) => r.step_number === 1 && r.active);
    let emailSent = false;

    if (step1 && dunningCase.status === "open") {
      const vars = {
        customer_email: dunningCase.customer_email,
        amount: formatCurrencyCents(dunningCase.amount_cents, dunningCase.currency),
        invoice_id: dunningCase.stripe_invoice_id,
        update_payment_url: `${getAppUrl()}/dashboard?tab=dunning&invoice=${encodeURIComponent(
          dunningCase.stripe_invoice_id
        )}`,
        company_name: project.name,
      };
      const mailRes = await sendDunningEmail({
        projectId,
        dunningCaseId: dunningCase.id,
        eventId: event.id,
        toEmail: dunningCase.customer_email,
        stepNumber: 1,
        subject: renderDunningTemplate(step1.subject, vars),
        body: renderDunningTemplate(step1.body_template, vars),
      });
      emailSent = mailRes.sent;
      if (mailRes.sent && dunningCase.current_step < 1) {
        db.prepare(
          "UPDATE dunning_cases SET current_step = 1, updated_at = ? WHERE id = ?"
        ).run(now, dunningCase.id);
      }
    }

    return {
      duplicate: false,
      processed: true,
      eventId: event.id,
      eventType: event.type,
      action: "dunning_case_opened",
      dunningCaseId: dunningCase.id,
      emailSent,
    };
  }

  if (event.type === "invoice.paid") {
    const invoiceKey = stripeInvoiceId;
    if (!invoiceKey) {
      return {
        duplicate: false,
        processed: true,
        eventId: event.id,
        eventType: event.type,
        action: "invoice_paid_no_invoice_id",
      };
    }

    const openCase = db
      .prepare(
        "SELECT * FROM dunning_cases WHERE project_id = ? AND stripe_invoice_id = ? AND status = 'open'"
      )
      .get(projectId, invoiceKey) as DunningCase | undefined;

    if (!openCase) {
      return {
        duplicate: false,
        processed: true,
        eventId: event.id,
        eventType: event.type,
        action: "invoice_paid_no_open_dunning_case",
        recoveredAmountCents: 0,
      };
    }

    const recoveredCents = openCase.amount_cents > 0 ? openCase.amount_cents : amountCents;
    db.prepare(
      `UPDATE dunning_cases
       SET status = 'recovered', amount_cents = ?, recovered_at = ?, updated_at = ?
       WHERE id = ? AND status = 'open'`
    ).run(recoveredCents, now, now, openCase.id);

    return {
      duplicate: false,
      processed: true,
      eventId: event.id,
      eventType: event.type,
      action: "dunning_recovered",
      dunningCaseId: openCase.id,
      recoveredAmountCents: recoveredCents,
    };
  }

  if (event.type === "customer.subscription.deleted") {
    const subKey = stripeSubscriptionId;
    const custKey = stripeCustomerId;
    const updated = db
      .prepare(
        `UPDATE dunning_cases
         SET status = 'canceled', updated_at = ?
         WHERE project_id = ? AND status = 'open'
           AND ((stripe_subscription_id != '' AND stripe_subscription_id = ?) OR stripe_customer_id = ?)`
      )
      .run(now, projectId, subKey, custKey);

    return {
      duplicate: false,
      processed: true,
      eventId: event.id,
      eventType: event.type,
      action:
        updated.changes > 0
          ? "dunning_cases_closed_as_canceled"
          : "subscription_deleted_recorded",
    };
  }

  return {
    duplicate: false,
    processed: true,
    eventId: event.id,
    eventType: event.type,
    action: "event_recorded_unhandled_type",
  };
}

/**
 * Triggers the next scheduled step (Day 3 -> Step 2, Day 7 -> Step 3) for an open dunning case.
 * Safe to invoke multiple times — strictly deduplicated by `(dunning_case_id, step_number)`.
 */
export async function advanceDunningCaseStep(
  projectId: string,
  caseId: string
): Promise<{
  ok: boolean;
  stepSent?: number;
  message: string;
}> {
  const db = getDb();
  const dunningCase = db
    .prepare("SELECT * FROM dunning_cases WHERE id = ? AND project_id = ?")
    .get(caseId, projectId) as DunningCase | undefined;

  if (!dunningCase) {
    return { ok: false, message: "Dunning case not found" };
  }
  if (dunningCase.status !== "open") {
    return { ok: false, message: `Case is already ${dunningCase.status}` };
  }

  const nextStep = (dunningCase.current_step + 1) as 1 | 2 | 3;
  if (nextStep > 3) {
    return { ok: false, message: "All 3 dunning steps have already been sent" };
  }

  const rules = listDunningRules(projectId);
  const rule = rules.find((r) => r.step_number === nextStep && r.active);
  if (!rule) {
    return { ok: false, message: `Dunning step ${nextStep} is disabled` };
  }

  const project = getDefaultProject();
  const vars = {
    customer_email: dunningCase.customer_email,
    amount: formatCurrencyCents(dunningCase.amount_cents, dunningCase.currency),
    invoice_id: dunningCase.stripe_invoice_id,
    update_payment_url: `${getAppUrl()}/dashboard?tab=dunning&invoice=${encodeURIComponent(
      dunningCase.stripe_invoice_id
    )}`,
    company_name: project.name,
  };

  const mailRes = await sendDunningEmail({
    projectId,
    dunningCaseId: dunningCase.id,
    eventId: `manual_step_${nextStep}_${dunningCase.id}`,
    toEmail: dunningCase.customer_email,
    stepNumber: nextStep,
    subject: renderDunningTemplate(rule.subject, vars),
    body: renderDunningTemplate(rule.body_template, vars),
  });

  const now = new Date().toISOString();
  db.prepare("UPDATE dunning_cases SET current_step = ?, updated_at = ? WHERE id = ?").run(
    nextStep,
    now,
    dunningCase.id
  );

  return {
    ok: true,
    stepSent: nextStep,
    message: mailRes.sent
      ? `Sent Day ${rule.delay_days} reminder (Step ${nextStep}) to ${dunningCase.customer_email}`
      : `Step ${nextStep} email was already sent (idempotent skip)`,
  };
}
