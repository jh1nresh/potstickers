import { performance } from "node:perf_hooks";
import {
  DEFAULT_PROJECT_ID,
  DEFAULT_PUBLIC_KEY,
  completeCancelSession,
  createCancelSession,
  getDashboardMetrics,
  getDb,
  listCancelSessions,
  listDunningCases,
  listDunningRules,
  listEmailOutbox,
  listOfferRules,
  listWebhookEvents,
  resetDbForTests,
} from "../src/lib/db.ts";
import { authenticatePublicWidgetKey } from "../src/lib/auth.ts";
import { processStripeWebhookEvent } from "../src/lib/dunning.ts";
import { EXIT_REASON_CODES, calculateSavedMrrCents, outcomeForOfferType, selectOfferRule } from "../src/lib/retention.ts";

const SESSIONS_SEED = 5000;
const CASES_SEED = 1000;
const WEBHOOKS_SEED = 2000;

function seedScaleDb() {
  const db = resetDbForTests(":memory:", false);
  const now = Date.now();

  db.exec("BEGIN");
  const insSession = db.prepare(
    `INSERT INTO cancel_sessions (
      id, project_id, customer_id, customer_email, subscription_id, plan_name,
      mrr_cents, reason_code, reason_note, offered_rule_id, offer_type, outcome,
      saved_mrr_cents, stripe_action_mode, stripe_action_ref, created_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'simulated', ?, ?, ?)`
  );
  const outcomes = ["saved_discount", "saved_pause", "saved_downgrade", "saved_feedback", "canceled"];
  for (let i = 0; i < SESSIONS_SEED; i++) {
    const reason = EXIT_REASON_CODES[i % EXIT_REASON_CODES.length];
    const outcome = outcomes[i % outcomes.length];
    const mrr = 4900 + (i % 6) * 5000;
    const saved = outcome === "canceled" ? 0 : Math.round(mrr * 0.7);
    const ts = new Date(now - (i % 30) * 86400_000 - i * 1000).toISOString();
    insSession.run(
      `cs_bench_${i}`,
      DEFAULT_PROJECT_ID,
      `cus_b_${i}`,
      `user${i}@bench-tenant.io`,
      `sub_b_${i}`,
      "Growth Plan",
      mrr,
      reason,
      `Bench note ${i} with extra diagnostic context for realistic row size`,
      `rule_${reason}`,
      "discount",
      outcome,
      saved,
      `sim_ref_${i}`,
      ts,
      ts
    );
  }

  const insCase = db.prepare(
    `INSERT INTO dunning_cases (
      id, project_id, stripe_invoice_id, stripe_customer_id, stripe_subscription_id,
      customer_email, amount_cents, currency, status, current_step, failure_reason,
      opened_at, recovered_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'usd', ?, ?, 'card_declined', ?, ?, ?)`
  );
  const insMail = db.prepare(
    `INSERT INTO email_outbox (
      id, project_id, dunning_case_id, event_id, to_email, step_number, subject,
      body, provider, provider_message_id, status, sent_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'Payment failed', 'Please update your card.', 'local_outbox', ?, 'sent', ?)`
  );
  const statuses = ["open", "recovered", "canceled"];
  for (let i = 0; i < CASES_SEED; i++) {
    const status = statuses[i % statuses.length];
    const ts = new Date(now - (i % 20) * 86400_000 - i * 1000).toISOString();
    insCase.run(
      `dcase_b_${i}`,
      DEFAULT_PROJECT_ID,
      `in_b_${i}`,
      `cus_db_${i}`,
      `sub_db_${i}`,
      `billing${i}@bench.io`,
      9900 + (i % 4) * 5000,
      status,
      1,
      ts,
      status === "recovered" ? ts : null,
      ts
    );
    insMail.run(
      `mail_b_${i}_1`,
      DEFAULT_PROJECT_ID,
      `dcase_b_${i}`,
      `evt_b_${i}`,
      `billing${i}@bench.io`,
      1,
      `local_b_${i}`,
      ts
    );
    if (i % 2 === 0) {
      insMail.run(
        `mail_b_${i}_2`,
        DEFAULT_PROJECT_ID,
        `dcase_b_${i}`,
        `evt_b2_${i}`,
        `billing${i}@bench.io`,
        2,
        `local_b2_${i}`,
        ts
      );
    }
  }

  const insWebhook = db.prepare(
    `INSERT INTO webhook_events (
      event_id, project_id, event_type, stripe_customer_id, stripe_invoice_id,
      stripe_subscription_id, amount_cents, status, payload_json, processed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'processed', ?, ?)`
  );
  for (let i = 0; i < WEBHOOKS_SEED; i++) {
    const ts = new Date(now - i * 60_000).toISOString();
    insWebhook.run(
      `evt_seed_b_${i}`,
      DEFAULT_PROJECT_ID,
      i % 2 === 0 ? "invoice.payment_failed" : "invoice.paid",
      `cus_db_${i % CASES_SEED}`,
      `in_b_${i % CASES_SEED}`,
      `sub_db_${i % CASES_SEED}`,
      14900,
      JSON.stringify({ id: `evt_seed_b_${i}`, type: "invoice.payment_failed" }),
      ts
    );
  }
  db.exec("COMMIT");
  return getDb();
}

async function bench(name, iterations, fn) {
  // Warmup
  for (let i = 0; i < Math.min(5, iterations); i++) {
    await fn(-1 - i);
  }
  const start = performance.now();
  for (let i = 0; i < iterations; i++) {
    await fn(i);
  }
  const elapsedMs = performance.now() - start;
  const avgMs = elapsedMs / iterations;
  const opsSec = (iterations / elapsedMs) * 1000;
  console.log(
    `${name.padEnd(44)} | ${avgMs.toFixed(3).padStart(8)} ms/op | ${Math.round(opsSec)
      .toLocaleString()
      .padStart(9)} ops/s | (${iterations} iters, ${elapsedMs.toFixed(1)}ms)`
  );
  return { name, avgMs, opsSec, elapsedMs, iterations };
}

async function main() {
  seedScaleDb();
  console.log(
    `Potstickers Hot-Path Benchmark (${SESSIONS_SEED} sessions, ${CASES_SEED} dunning cases, ${WEBHOOKS_SEED} webhooks)`
  );
  console.log("-".repeat(102));

  await bench("1. Dashboard overview aggregation", 50, () => {
    getDashboardMetrics(DEFAULT_PROJECT_ID);
    listOfferRules(DEFAULT_PROJECT_ID);
    listCancelSessions(DEFAULT_PROJECT_ID, 40);
    listDunningRules(DEFAULT_PROJECT_ID);
    listDunningCases(DEFAULT_PROJECT_ID, 30);
    listWebhookEvents(DEFAULT_PROJECT_ID, 30);
    listEmailOutbox(DEFAULT_PROJECT_ID, 30);
  });

  await bench("2. Cancel flow match + create + complete", 400, (i) => {
    const rules = listOfferRules(DEFAULT_PROJECT_ID);
    const reason = EXIT_REASON_CODES[Math.abs(i) % EXIT_REASON_CODES.length];
    const rule = selectOfferRule(rules, reason);
    const session = createCancelSession({
      project_id: DEFAULT_PROJECT_ID,
      customer_id: `cus_hot_${i}`,
      customer_email: `hot${i}@acme.io`,
      subscription_id: `sub_hot_${i}`,
      plan_name: "Growth Plan",
      mrr_cents: 19900,
      reason_code: reason,
      reason_note: "Budget tightening",
      offered_rule_id: rule.id,
      offer_type: rule.offer_type,
    });
    const saved = calculateSavedMrrCents({
      mrrCents: session.mrr_cents,
      offerType: rule.offer_type,
      accepted: true,
      discountPercent: rule.discount_percent,
      downgradePriceCents: rule.downgrade_price_cents,
    });
    completeCancelSession({
      id: session.id,
      outcome: outcomeForOfferType(rule.offer_type, true),
      saved_mrr_cents: saved,
      stripe_action_mode: "simulated",
      stripe_action_ref: `sim_bench_${i}`,
    });
  });

  await bench("3. Stripe webhook ingest + replay dedupe", 300, async (i) => {
    const inv = `in_wh_hot_${i}`;
    const evtFail = {
      id: `evt_wh_fail_${i}`,
      type: "invoice.payment_failed",
      data: {
        object: {
          id: inv,
          customer: `cus_wh_${i}`,
          subscription: `sub_wh_${i}`,
          customer_email: `wh${i}@acme.io`,
          amount_due: 14900,
          currency: "usd",
        },
      },
    };
    await processStripeWebhookEvent(DEFAULT_PROJECT_ID, evtFail);
    // Immediate replay (idempotent dedupe path)
    await processStripeWebhookEvent(DEFAULT_PROJECT_ID, evtFail);
    // Recovery
    await processStripeWebhookEvent(DEFAULT_PROJECT_ID, {
      id: `evt_wh_paid_${i}`,
      type: "invoice.paid",
      data: { object: { id: inv, amount_paid: 14900, currency: "usd" } },
    });
  });

  await bench("4. Widget config lookup (/api/widget/config)", 1500, () => {
    const auth = authenticatePublicWidgetKey(DEFAULT_PUBLIC_KEY);
    if (!auth.ok || !auth.project) throw new Error("Auth failed");
    listOfferRules(auth.project.id).filter((r) => r.active);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
