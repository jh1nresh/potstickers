import crypto from "crypto";
import { getDb, getDefaultProject, getProjectById, listDunningRules, stmt } from "./db";
import { sendDunningEmail } from "./mailer";
import { formatCurrencyCents, renderDunningTemplate } from "./retention";
import type { DunningCase } from "./types";

export interface NormalizedStripeEvent {
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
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

const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);
const num = (v: unknown, fallback = 0): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : fallback;
const getAppUrl = (): string => process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3101";

function buildEmailVars(dc: DunningCase, companyName: string) {
  return {
    customer_email: dc.customer_email,
    amount: formatCurrencyCents(dc.amount_cents, dc.currency),
    invoice_id: dc.stripe_invoice_id,
    update_payment_url: `${getAppUrl()}/dashboard?tab=dunning&invoice=${encodeURIComponent(dc.stripe_invoice_id)}`,
    company_name: companyName,
  };
}

/**
 * Idempotent Stripe webhook processor.
 * Guarantees:
 * - Replaying event.id is strictly a no-op (zero JSON serialization on hit, zero side effects).
 * - Out-of-order invoice.paid before invoice.payment_failed never opens a zombie dunning case.
 * - Recovered/canceled cases never regress; recovered revenue is counted strictly once.
 */
export async function processStripeWebhookEvent(
  projectId: string,
  event: NormalizedStripeEvent
): Promise<WebhookProcessResult> {
  const db = getDb();

  // Fast-path duplicate check avoids JSON.stringify allocation on replays
  if (stmt(db, "SELECT 1 FROM webhook_events WHERE event_id = ?").get(event.id)) {
    return { duplicate: true, processed: false, eventId: event.id, eventType: event.type, action: "duplicate_ignored" };
  }

  const now = new Date().toISOString();
  const obj = event.data?.object ?? {};
  const stripeCustomerId = str(obj.customer);
  const stripeInvoiceId = event.type.startsWith("invoice.") ? str(obj.id) : str(obj.latest_invoice);
  const stripeSubscriptionId = event.type.startsWith("customer.subscription.") ? str(obj.id) : str(obj.subscription);
  const amountCents = num(obj.amount_due ?? obj.amount_paid ?? obj.total);
  const currency = str(obj.currency, "usd");
  const customerEmail = str(
    obj.customer_email ?? (obj.metadata && typeof obj.metadata === "object" ? (obj.metadata as Record<string, unknown>).customer_email : undefined),
    "customer@example.com"
  );

  // Atomic idempotency gate: INSERT OR IGNORE keyed by event_id
  const ins = stmt(
    db,
    `INSERT OR IGNORE INTO webhook_events (event_id, project_id, event_type, stripe_customer_id, stripe_invoice_id, stripe_subscription_id, amount_cents, status, payload_json, processed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'processed', ?, ?)`
  ).run(event.id, projectId, event.type, stripeCustomerId, stripeInvoiceId, stripeSubscriptionId, amountCents, JSON.stringify(event), now);

  if (ins.changes === 0) {
    return { duplicate: true, processed: false, eventId: event.id, eventType: event.type, action: "duplicate_ignored" };
  }

  const project = getProjectById(projectId) ?? getDefaultProject();

  if (event.type === "invoice.payment_failed") {
    const invoiceKey = stripeInvoiceId || `in_auto_${event.id}`;

    // Out-of-order guard: if invoice.paid was already recorded for this invoice, do not open a zombie case
    if (
      stripeInvoiceId &&
      stmt(db, "SELECT 1 FROM webhook_events WHERE project_id = ? AND stripe_invoice_id = ? AND event_type = 'invoice.paid' LIMIT 1").get(
        projectId,
        stripeInvoiceId
      )
    ) {
      return {
        duplicate: false,
        processed: true,
        eventId: event.id,
        eventType: event.type,
        action: "late_failure_after_paid_ignored",
        emailSent: false,
      };
    }

    const failureReason = str(
      obj.last_finalization_error && typeof obj.last_finalization_error === "object"
        ? (obj.last_finalization_error as Record<string, unknown>).code
        : obj.failure_reason,
      "card_declined"
    );

    const caseId = `dcase_${crypto.randomBytes(6).toString("hex")}`;
    const insCase = stmt(
      db,
      `INSERT OR IGNORE INTO dunning_cases (id, project_id, stripe_invoice_id, stripe_customer_id, stripe_subscription_id, customer_email, amount_cents, currency, status, current_step, failure_reason, opened_at, recovered_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', 0, ?, ?, NULL, ?)`
    ).run(caseId, projectId, invoiceKey, stripeCustomerId || "cus_unknown", stripeSubscriptionId, customerEmail, amountCents, currency, failureReason, now, now);

    const dunningCase: DunningCase =
      insCase.changes > 0
        ? {
            id: caseId, project_id: projectId, stripe_invoice_id: invoiceKey,
            stripe_customer_id: stripeCustomerId || "cus_unknown", stripe_subscription_id: stripeSubscriptionId,
            customer_email: customerEmail, amount_cents: amountCents, currency, status: "open",
            current_step: 0, failure_reason: failureReason, opened_at: now, recovered_at: null, updated_at: now,
          }
        : (stmt(db, "SELECT * FROM dunning_cases WHERE project_id = ? AND stripe_invoice_id = ?").get(
            projectId,
            invoiceKey
          ) as unknown as DunningCase);

    const step1 = listDunningRules(projectId).find((r) => r.step_number === 1 && r.active);
    let emailSent = false;

    if (step1 && dunningCase.status === "open") {
      const vars = buildEmailVars(dunningCase, project.name);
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
        stmt(db, "UPDATE dunning_cases SET current_step = 1, updated_at = ? WHERE id = ? AND status = 'open' AND current_step < 1").run(
          now,
          dunningCase.id
        );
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
    if (!stripeInvoiceId) {
      return { duplicate: false, processed: true, eventId: event.id, eventType: event.type, action: "invoice_paid_no_invoice_id" };
    }

    const openCase = stmt(db, "SELECT * FROM dunning_cases WHERE project_id = ? AND stripe_invoice_id = ? AND status = 'open'").get(
      projectId,
      stripeInvoiceId
    ) as DunningCase | undefined;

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
    const upd = stmt(
      db,
      `UPDATE dunning_cases SET status = 'recovered', amount_cents = ?, recovered_at = ?, updated_at = ?
       WHERE id = ? AND status = 'open'`
    ).run(recoveredCents, now, now, openCase.id);

    return {
      duplicate: false,
      processed: true,
      eventId: event.id,
      eventType: event.type,
      action: upd.changes > 0 ? "dunning_recovered" : "invoice_paid_no_open_dunning_case",
      dunningCaseId: openCase.id,
      recoveredAmountCents: upd.changes > 0 ? recoveredCents : 0,
    };
  }

  if (event.type === "customer.subscription.deleted") {
    const updated =
      stripeSubscriptionId || stripeCustomerId
        ? stmt(
            db,
            `UPDATE dunning_cases SET status = 'canceled', updated_at = ?
             WHERE project_id = ? AND status = 'open'
               AND ((? != '' AND stripe_subscription_id = ?) OR (? != '' AND stripe_customer_id = ?))`
          ).run(now, projectId, stripeSubscriptionId, stripeSubscriptionId, stripeCustomerId, stripeCustomerId)
        : { changes: 0 };

    return {
      duplicate: false,
      processed: true,
      eventId: event.id,
      eventType: event.type,
      action: updated.changes > 0 ? "dunning_cases_closed_as_canceled" : "subscription_deleted_recorded",
    };
  }

  return { duplicate: false, processed: true, eventId: event.id, eventType: event.type, action: "event_recorded_unhandled_type" };
}

export async function advanceDunningCaseStep(
  projectId: string,
  caseId: string
): Promise<{ ok: boolean; stepSent?: number; message: string }> {
  const db = getDb();
  const dunningCase = stmt(db, "SELECT * FROM dunning_cases WHERE id = ? AND project_id = ?").get(caseId, projectId) as DunningCase | undefined;

  if (!dunningCase) return { ok: false, message: "Dunning case not found" };
  if (dunningCase.status !== "open") return { ok: false, message: `Case is already ${dunningCase.status}` };

  const nextStep = (dunningCase.current_step + 1) as 1 | 2 | 3;
  if (nextStep > 3) return { ok: false, message: "All 3 dunning steps have already been sent" };

  const rule = listDunningRules(projectId).find((r) => r.step_number === nextStep && r.active);
  if (!rule) return { ok: false, message: `Dunning step ${nextStep} is disabled` };

  const project = getProjectById(projectId) ?? getDefaultProject();
  const vars = buildEmailVars(dunningCase, project.name);
  const mailRes = await sendDunningEmail({
    projectId,
    dunningCaseId: dunningCase.id,
    eventId: `manual_step_${nextStep}_${dunningCase.id}`,
    toEmail: dunningCase.customer_email,
    stepNumber: nextStep,
    subject: renderDunningTemplate(rule.subject, vars),
    body: renderDunningTemplate(rule.body_template, vars),
  });

  stmt(db, "UPDATE dunning_cases SET current_step = ?, updated_at = ? WHERE id = ? AND status = 'open' AND current_step < ?").run(
    nextStep,
    new Date().toISOString(),
    dunningCase.id,
    nextStep
  );

  return {
    ok: true,
    stepSent: nextStep,
    message: mailRes.sent
      ? `Sent Day ${rule.delay_days} reminder (Step ${nextStep}) to ${dunningCase.customer_email}`
      : `Step ${nextStep} email was already sent (idempotent skip)`,
  };
}
