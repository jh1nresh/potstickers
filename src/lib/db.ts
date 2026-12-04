import { DatabaseSync, type StatementSync } from "node:sqlite";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { resolveDbPath } from "./db-adapter";
import { EXIT_REASONS, calculateSaveRate } from "./retention";
import type {
  CancelOutcome,
  CancelSession,
  DashboardMetrics,
  DunningCase,
  DunningRule,
  EmailOutboxItem,
  ExitReasonCode,
  OfferRule,
  OfferType,
  ProjectRecord,
  ReasonBreakdownItem,
  WebhookEventRecord,
} from "./types";

export const DEFAULT_PROJECT_ID = "proj_default";
export const DEFAULT_PUBLIC_KEY = "pk_live_potstickers_demo_01";
export const DEFAULT_SECRET_KEY = "sk_live_potstickers_demo_secret_01";
export const DEFAULT_WEBHOOK_SECRET = "whsec_potstickers_local_dev_secret_01";

let dbInstance: DatabaseSync | null = null;
let currentDbPath: string | null = null;

interface DbCache {
  stmts: Map<string, StatementSync>;
  offerRules: Map<string, OfferRule[]>;
  dunningRules: Map<string, DunningRule[]>;
  projectById: Map<string, ProjectRecord>;
  projectByPublicKey: Map<string, ProjectRecord>;
  projectByKeyHash: Map<string, ProjectRecord>;
}

const dbCaches = new WeakMap<DatabaseSync, DbCache>();

function getCache(db: DatabaseSync): DbCache {
  let c = dbCaches.get(db);
  if (!c) {
    c = {
      stmts: new Map(),
      offerRules: new Map(),
      dunningRules: new Map(),
      projectById: new Map(),
      projectByPublicKey: new Map(),
      projectByKeyHash: new Map(),
    };
    dbCaches.set(db, c);
  }
  return c;
}

export function stmt(db: DatabaseSync, sql: string): StatementSync {
  const { stmts } = getCache(db);
  let s = stmts.get(sql);
  if (!s) {
    s = db.prepare(sql);
    stmts.set(sql, s);
  }
  return s;
}

export function invalidateProjectCaches(db = getDb()): void {
  const c = getCache(db);
  c.projectById.clear();
  c.projectByPublicKey.clear();
  c.projectByKeyHash.clear();
}

export const hashSecret = (raw: string): string =>
  crypto.createHash("sha256").update(raw).digest("hex");

function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      api_key_hash TEXT NOT NULL,
      api_key_prefix TEXT NOT NULL,
      public_key TEXT NOT NULL UNIQUE,
      webhook_secret TEXT NOT NULL,
      brand_color TEXT NOT NULL DEFAULT '#C84B31',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS offer_rules (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      reason_code TEXT NOT NULL,
      reason_label TEXT NOT NULL,
      offer_type TEXT NOT NULL CHECK (offer_type IN ('discount','pause','downgrade','feedback')),
      headline TEXT NOT NULL,
      description TEXT NOT NULL,
      cta_label TEXT NOT NULL,
      discount_percent INTEGER NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 95),
      duration_months INTEGER NOT NULL DEFAULT 0 CHECK (duration_months BETWEEN 0 AND 24),
      pause_months INTEGER NOT NULL DEFAULT 0 CHECK (pause_months BETWEEN 0 AND 6),
      downgrade_plan_name TEXT NOT NULL DEFAULT '',
      downgrade_price_cents INTEGER NOT NULL DEFAULT 0 CHECK (downgrade_price_cents >= 0),
      active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
      priority INTEGER NOT NULL DEFAULT 10,
      updated_at TEXT NOT NULL,
      UNIQUE(project_id, reason_code)
    );

    CREATE TABLE IF NOT EXISTS cancel_sessions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      customer_id TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      subscription_id TEXT NOT NULL,
      plan_name TEXT NOT NULL,
      mrr_cents INTEGER NOT NULL CHECK (mrr_cents >= 0),
      reason_code TEXT NOT NULL,
      reason_note TEXT NOT NULL DEFAULT '',
      offered_rule_id TEXT,
      offer_type TEXT NOT NULL CHECK (offer_type IN ('discount','pause','downgrade','feedback')),
      outcome TEXT NOT NULL CHECK (outcome IN ('started','saved_discount','saved_pause','saved_downgrade','saved_feedback','canceled')),
      saved_mrr_cents INTEGER NOT NULL DEFAULT 0 CHECK (
        saved_mrr_cents >= 0
        AND saved_mrr_cents <= mrr_cents
        AND (outcome NOT IN ('started','canceled') OR saved_mrr_cents = 0)
      ),
      stripe_action_mode TEXT NOT NULL DEFAULT 'simulated' CHECK (stripe_action_mode IN ('live','simulated')),
      stripe_action_ref TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      completed_at TEXT CHECK ((outcome = 'started' AND completed_at IS NULL) OR (outcome != 'started' AND completed_at IS NOT NULL))
    );

    CREATE TABLE IF NOT EXISTS webhook_events (
      event_id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      stripe_customer_id TEXT NOT NULL DEFAULT '',
      stripe_invoice_id TEXT NOT NULL DEFAULT '',
      stripe_subscription_id TEXT NOT NULL DEFAULT '',
      amount_cents INTEGER NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
      status TEXT NOT NULL DEFAULT 'processed',
      payload_json TEXT NOT NULL,
      processed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dunning_cases (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      stripe_invoice_id TEXT NOT NULL,
      stripe_customer_id TEXT NOT NULL,
      stripe_subscription_id TEXT NOT NULL DEFAULT '',
      customer_email TEXT NOT NULL,
      amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
      currency TEXT NOT NULL DEFAULT 'usd',
      status TEXT NOT NULL CHECK (status IN ('open','recovered','canceled')),
      current_step INTEGER NOT NULL DEFAULT 0 CHECK (current_step BETWEEN 0 AND 3),
      failure_reason TEXT NOT NULL DEFAULT 'card_declined',
      opened_at TEXT NOT NULL,
      recovered_at TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE(project_id, stripe_invoice_id)
    );

    CREATE TABLE IF NOT EXISTS dunning_rules (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      step_number INTEGER NOT NULL CHECK (step_number IN (1, 2, 3)),
      delay_days INTEGER NOT NULL CHECK (delay_days BETWEEN 0 AND 30),
      subject TEXT NOT NULL,
      body_template TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
      updated_at TEXT NOT NULL,
      UNIQUE(project_id, step_number)
    );

    CREATE TABLE IF NOT EXISTS email_outbox (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      dunning_case_id TEXT NOT NULL REFERENCES dunning_cases(id) ON DELETE CASCADE,
      event_id TEXT NOT NULL DEFAULT '',
      to_email TEXT NOT NULL,
      step_number INTEGER NOT NULL CHECK (step_number IN (1, 2, 3)),
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'local_outbox' CHECK (provider IN ('resend','smtp','local_outbox')),
      provider_message_id TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'sent',
      sent_at TEXT NOT NULL,
      UNIQUE(dunning_case_id, step_number)
    );

    -- O(1) ACID-maintained rollup tables for instant dashboard metrics at any table size
    CREATE TABLE IF NOT EXISTS project_reason_stats (
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      reason_code TEXT NOT NULL,
      total INTEGER NOT NULL DEFAULT 0,
      saved INTEGER NOT NULL DEFAULT 0,
      canceled INTEGER NOT NULL DEFAULT 0,
      saved_mrr INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (project_id, reason_code)
    );

    CREATE TABLE IF NOT EXISTS project_dunning_stats (
      project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
      recovered_cents INTEGER NOT NULL DEFAULT 0,
      recovered_count INTEGER NOT NULL DEFAULT 0,
      open_count INTEGER NOT NULL DEFAULT 0,
      at_risk_cents INTEGER NOT NULL DEFAULT 0,
      emails_sent_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TRIGGER IF NOT EXISTS tr_cs_ins AFTER INSERT ON cancel_sessions WHEN NEW.outcome != 'started' BEGIN
      INSERT INTO project_reason_stats (project_id, reason_code, total, saved, canceled, saved_mrr)
      VALUES (NEW.project_id, NEW.reason_code, 1, CASE WHEN NEW.outcome != 'canceled' THEN 1 ELSE 0 END, CASE WHEN NEW.outcome = 'canceled' THEN 1 ELSE 0 END, NEW.saved_mrr_cents)
      ON CONFLICT(project_id, reason_code) DO UPDATE SET
        total = total + 1,
        saved = saved + CASE WHEN NEW.outcome != 'canceled' THEN 1 ELSE 0 END,
        canceled = canceled + CASE WHEN NEW.outcome = 'canceled' THEN 1 ELSE 0 END,
        saved_mrr = saved_mrr + NEW.saved_mrr_cents;
    END;

    CREATE TRIGGER IF NOT EXISTS tr_cs_upd AFTER UPDATE OF outcome, saved_mrr_cents ON cancel_sessions WHEN OLD.outcome = 'started' AND NEW.outcome != 'started' BEGIN
      INSERT INTO project_reason_stats (project_id, reason_code, total, saved, canceled, saved_mrr)
      VALUES (NEW.project_id, NEW.reason_code, 1, CASE WHEN NEW.outcome != 'canceled' THEN 1 ELSE 0 END, CASE WHEN NEW.outcome = 'canceled' THEN 1 ELSE 0 END, NEW.saved_mrr_cents)
      ON CONFLICT(project_id, reason_code) DO UPDATE SET
        total = total + 1,
        saved = saved + CASE WHEN NEW.outcome != 'canceled' THEN 1 ELSE 0 END,
        canceled = canceled + CASE WHEN NEW.outcome = 'canceled' THEN 1 ELSE 0 END,
        saved_mrr = saved_mrr + NEW.saved_mrr_cents;
    END;

    CREATE TRIGGER IF NOT EXISTS tr_cs_del AFTER DELETE ON cancel_sessions WHEN OLD.outcome != 'started' BEGIN
      UPDATE project_reason_stats SET
        total = MAX(0, total - 1),
        saved = MAX(0, saved - CASE WHEN OLD.outcome != 'canceled' THEN 1 ELSE 0 END),
        canceled = MAX(0, canceled - CASE WHEN OLD.outcome = 'canceled' THEN 1 ELSE 0 END),
        saved_mrr = MAX(0, saved_mrr - OLD.saved_mrr_cents)
      WHERE project_id = OLD.project_id AND reason_code = OLD.reason_code;
    END;

    CREATE TRIGGER IF NOT EXISTS tr_dc_ins AFTER INSERT ON dunning_cases BEGIN
      INSERT INTO project_dunning_stats (project_id, recovered_cents, recovered_count, open_count, at_risk_cents, emails_sent_count)
      VALUES (
        NEW.project_id,
        CASE WHEN NEW.status = 'recovered' THEN NEW.amount_cents ELSE 0 END,
        CASE WHEN NEW.status = 'recovered' THEN 1 ELSE 0 END,
        CASE WHEN NEW.status = 'open' THEN 1 ELSE 0 END,
        CASE WHEN NEW.status = 'open' THEN NEW.amount_cents ELSE 0 END,
        0
      )
      ON CONFLICT(project_id) DO UPDATE SET
        recovered_cents = recovered_cents + CASE WHEN NEW.status = 'recovered' THEN NEW.amount_cents ELSE 0 END,
        recovered_count = recovered_count + CASE WHEN NEW.status = 'recovered' THEN 1 ELSE 0 END,
        open_count = open_count + CASE WHEN NEW.status = 'open' THEN 1 ELSE 0 END,
        at_risk_cents = at_risk_cents + CASE WHEN NEW.status = 'open' THEN NEW.amount_cents ELSE 0 END;
    END;

    CREATE TRIGGER IF NOT EXISTS tr_dc_upd AFTER UPDATE OF status, amount_cents ON dunning_cases BEGIN
      UPDATE project_dunning_stats SET
        recovered_cents = MAX(0, recovered_cents
          - CASE WHEN OLD.status = 'recovered' THEN OLD.amount_cents ELSE 0 END
          + CASE WHEN NEW.status = 'recovered' THEN NEW.amount_cents ELSE 0 END),
        recovered_count = MAX(0, recovered_count
          - CASE WHEN OLD.status = 'recovered' THEN 1 ELSE 0 END
          + CASE WHEN NEW.status = 'recovered' THEN 1 ELSE 0 END),
        open_count = MAX(0, open_count
          - CASE WHEN OLD.status = 'open' THEN 1 ELSE 0 END
          + CASE WHEN NEW.status = 'open' THEN 1 ELSE 0 END),
        at_risk_cents = MAX(0, at_risk_cents
          - CASE WHEN OLD.status = 'open' THEN OLD.amount_cents ELSE 0 END
          + CASE WHEN NEW.status = 'open' THEN NEW.amount_cents ELSE 0 END)
      WHERE project_id = NEW.project_id;
    END;

    CREATE TRIGGER IF NOT EXISTS tr_mail_ins AFTER INSERT ON email_outbox BEGIN
      INSERT INTO project_dunning_stats (project_id, emails_sent_count) VALUES (NEW.project_id, 1)
      ON CONFLICT(project_id) DO UPDATE SET emails_sent_count = emails_sent_count + 1;
    END;

    -- Surgical composite indexes aligned with every hot query
    CREATE INDEX IF NOT EXISTS idx_projects_api_key_hash ON projects(api_key_hash);
    CREATE INDEX IF NOT EXISTS idx_offer_rules_project_prio ON offer_rules(project_id, priority, reason_code);
    CREATE INDEX IF NOT EXISTS idx_cancel_sessions_project_created ON cancel_sessions(project_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_dunning_cases_project_updated ON dunning_cases(project_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_webhook_events_project_processed ON webhook_events(project_id, processed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_webhook_events_paid ON webhook_events(project_id, stripe_invoice_id) WHERE event_type = 'invoice.paid';
    CREATE INDEX IF NOT EXISTS idx_email_outbox_project_sent ON email_outbox(project_id, sent_at DESC);
  `);

  // One-time backfill if opening an existing pre-rollup SQLite database file
  const hasStats = db.prepare("SELECT 1 FROM project_reason_stats LIMIT 1").get();
  const hasSessions = db.prepare("SELECT 1 FROM cancel_sessions WHERE outcome != 'started' LIMIT 1").get();
  if (!hasStats && hasSessions) {
    db.exec(`
      INSERT OR REPLACE INTO project_reason_stats (project_id, reason_code, total, saved, canceled, saved_mrr)
      SELECT project_id, reason_code, COUNT(*), SUM(outcome != 'canceled'), SUM(outcome = 'canceled'), SUM(saved_mrr_cents)
      FROM cancel_sessions WHERE outcome != 'started' GROUP BY project_id, reason_code;
    `);
  }
  const hasDunningStats = db.prepare("SELECT 1 FROM project_dunning_stats LIMIT 1").get();
  const hasCasesOrMail = db.prepare("SELECT 1 FROM dunning_cases LIMIT 1").get() || db.prepare("SELECT 1 FROM email_outbox LIMIT 1").get();
  if (!hasDunningStats && hasCasesOrMail) {
    db.exec(`
      INSERT OR REPLACE INTO project_dunning_stats (project_id, recovered_cents, recovered_count, open_count, at_risk_cents, emails_sent_count)
      SELECT
        p.id,
        COALESCE((SELECT SUM(amount_cents) FROM dunning_cases WHERE project_id = p.id AND status = 'recovered'), 0),
        COALESCE((SELECT COUNT(*) FROM dunning_cases WHERE project_id = p.id AND status = 'recovered'), 0),
        COALESCE((SELECT COUNT(*) FROM dunning_cases WHERE project_id = p.id AND status = 'open'), 0),
        COALESCE((SELECT SUM(amount_cents) FROM dunning_cases WHERE project_id = p.id AND status = 'open'), 0),
        COALESCE((SELECT COUNT(*) FROM email_outbox WHERE project_id = p.id), 0)
      FROM projects p;
    `);
  }
}

function seedInitialData(db: DatabaseSync, includeDemoHistory: boolean): void {
  if (db.prepare("SELECT id FROM projects WHERE id = ?").get(DEFAULT_PROJECT_ID)) return;

  const nowMs = Date.now();
  const iso = (daysAgo: number, hoursAgo = 0) =>
    new Date(nowMs - (daysAgo * 24 + hoursAgo) * 3600_000).toISOString();

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim() || DEFAULT_WEBHOOK_SECRET;
  const secretKey = process.env.POTSTICKERS_ADMIN_TOKEN?.trim() || DEFAULT_SECRET_KEY;

  db.exec("BEGIN");
  try {
    db.prepare(
      `INSERT INTO projects (id, name, api_key_hash, api_key_prefix, public_key, webhook_secret, brand_color, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      DEFAULT_PROJECT_ID,
      "Acme Cloud",
      hashSecret(secretKey),
      `${secretKey.slice(0, 14)}...`,
      DEFAULT_PUBLIC_KEY,
      webhookSecret,
      "#C84B31",
      iso(30)
    );

    const ruleRows: Array<[string, ExitReasonCode, string, OfferType, string, string, string, number, number, number, string, number, number]> = [
      ["rule_too_expensive", "too_expensive", "Too expensive for our current budget", "discount", "Keep your workspace for 30% off the next 3 months", "Budgets fluctuate. Apply an automatic 30% Stripe coupon for your next 3 billing cycles — keep all your data and workflows intact.", "Apply 30% off for 3 months", 30, 3, 0, "", 0, 1],
      ["rule_temporary_pause", "temporary_pause", "Taking a temporary break", "pause", "Pause your subscription for 1 month — $0 billed", "Don't lose your settings or history. We'll pause billing in Stripe for 1 month and resume automatically when you're back.", "Pause billing for 1 month", 0, 0, 1, "", 0, 2],
      ["rule_missing_features", "missing_features", "Missing features we need", "feedback", "Book a 15-min roadmap call + get 1 month credited", "Our engineering founder ships customer requests weekly. Share the missing capability and stay on while we prioritize it for you.", "Keep plan & unlock founder credit", 20, 1, 0, "", 0, 3],
      ["rule_switching_competitor", "switching_competitor", "Switching to another tool", "discount", "Stay for 40% off for 2 months while you compare", "Migrations take time. Keep your active workspace running at 40% off so your team isn't rushed into an irreversible cutover.", "Claim 40% off for 2 months", 40, 2, 0, "", 0, 4],
      ["rule_technical_issues", "technical_issues", "Ran into bugs or technical issues", "feedback", "Priority engineering fix + 50% off this month", "We take reliability seriously. Let our team jump directly on the bug today and credit your current billing cycle.", "Escalate to engineering & stay", 50, 1, 0, "", 0, 5],
      ["rule_other", "other", "Other reason", "downgrade", "Drop down to Starter Lite ($19/mo) instead of canceling", "Keep your workspace active, preserve all saved exports, and downgrade to our lightweight maintenance plan.", "Switch to Starter Lite ($19/mo)", 0, 0, 0, "Starter Lite", 1900, 6],
    ];
    const insRule = db.prepare(
      `INSERT INTO offer_rules (id, project_id, reason_code, reason_label, offer_type, headline, description, cta_label, discount_percent, duration_months, pause_months, downgrade_plan_name, downgrade_price_cents, active, priority, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    );
    for (const r of ruleRows) insRule.run(r[0], DEFAULT_PROJECT_ID, r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10], r[11], r[12], iso(14));

    const dunningRows: Array<[string, number, number, string, string]> = [
      ["dun_step_1", 1, 0, "Quick heads-up: your {{company_name}} payment of {{amount}} failed", "Hi {{customer_email}},\n\nYour recent Stripe invoice ({{invoice_id}}) for {{amount}} didn't go through — usually just an expired card or bank limit.\n\nUpdate your payment method in 30 seconds to keep your workspace active:\n{{update_payment_url}}\n\nNo action needed if you already updated your card."],
      ["dun_step_2", 2, 3, "Reminder: update your card to avoid interruption ({{amount}})", "Hi {{customer_email}},\n\nStripe will retry invoice {{invoice_id}} ({{amount}}) soon. Please refresh your billing details so your team doesn't lose access:\n{{update_payment_url}}\n\nReply directly to this email if you need an invoice copy or billing extension."],
      ["dun_step_3", 3, 7, "Final notice: {{company_name}} subscription pauses tomorrow", "Hi {{customer_email}},\n\nThis is our final reminder for unpaid invoice {{invoice_id}} ({{amount}}). Update your card today to keep your subscription uninterrupted:\n{{update_payment_url}}\n\nWe're here if anything looks off."],
    ];
    const insDunning = db.prepare(
      `INSERT INTO dunning_rules (id, project_id, step_number, delay_days, subject, body_template, active, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
    );
    for (const dr of dunningRows) insDunning.run(dr[0], DEFAULT_PROJECT_ID, dr[1], dr[2], dr[3], dr[4], iso(14));

    if (includeDemoHistory) {
      const seedSessions: Array<[string, string, string, string, string, number, ExitReasonCode, string, string, OfferType, CancelOutcome, number, string, number]> = [
        ["cs_seed_01", "cus_Q91aL", "maya@northstarlabs.io", "sub_1Q91aL", "Growth Plan", 19900, "too_expensive", "Q4 budget freeze until January", "rule_too_expensive", "discount", "saved_discount", 13930, "sim_cpn_30pct_3mo_01", 1],
        ["cs_seed_02", "cus_Q84kM", "daniel@fieldwork.co", "sub_1Q84kM", "Pro Plan", 9900, "temporary_pause", "Between client campaigns this month", "rule_temporary_pause", "pause", "saved_pause", 9900, "sim_pause_1mo_02", 2],
        ["cs_seed_03", "cus_Q77pX", "elena@kestrelops.dev", "sub_1Q77pX", "Scale Plan", 29900, "switching_competitor", "Testing an all-in-one suite", "rule_switching_competitor", "discount", "canceled", 0, "sim_cancel_03", 3],
        ["cs_seed_04", "cus_Q71zN", "samir@verveanalytics.com", "sub_1Q71zN", "Growth Plan", 19900, "too_expensive", "Seat count dropped by half", "rule_too_expensive", "discount", "saved_discount", 13930, "sim_cpn_30pct_3mo_04", 4],
        ["cs_seed_05", "cus_Q68tR", "hannah@studioframe.design", "sub_1Q68tR", "Pro Plan", 9900, "missing_features", "Need Slack alerts for webhook retries", "rule_missing_features", "feedback", "saved_feedback", 9900, "sim_feedback_05", 5],
        ["cs_seed_06", "cus_Q61wQ", "lucas@foundrypay.com", "sub_1Q61wQ", "Pro Plan", 9900, "technical_issues", "CSV export timed out on 50k rows", "rule_technical_issues", "feedback", "saved_feedback", 9900, "sim_feedback_06", 6],
        ["cs_seed_07", "cus_Q55bV", "rachel@oakridge.io", "sub_1Q55bV", "Growth Plan", 19900, "other", "Wrapping up seasonal project", "rule_other", "downgrade", "saved_downgrade", 1900, "sim_downgrade_07", 8],
        ["cs_seed_08", "cus_Q49cS", "owen@meridianpress.co", "sub_1Q49cS", "Pro Plan", 9900, "missing_features", "Need SSO SAML support", "rule_missing_features", "feedback", "canceled", 0, "sim_cancel_08", 9],
        ["cs_seed_09", "cus_Q42mJ", "priya@brightcart.shop", "sub_1Q42mJ", "Scale Plan", 29900, "too_expensive", "Looking to trim SaaS burn", "rule_too_expensive", "discount", "saved_discount", 20930, "sim_cpn_30pct_3mo_09", 11],
        ["cs_seed_10", "cus_Q33dK", "ben@cobaltdev.net", "sub_1Q33dK", "Pro Plan", 9900, "temporary_pause", "Pausing during team offsite", "rule_temporary_pause", "pause", "canceled", 0, "sim_cancel_10", 12],
      ];
      const insSession = db.prepare(
        `INSERT INTO cancel_sessions (id, project_id, customer_id, customer_email, subscription_id, plan_name, mrr_cents, reason_code, reason_note, offered_rule_id, offer_type, outcome, saved_mrr_cents, stripe_action_mode, stripe_action_ref, created_at, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'simulated', ?, ?, ?)`
      );
      for (const s of seedSessions) {
        const ts = iso(s[13], 3);
        insSession.run(s[0], DEFAULT_PROJECT_ID, s[1], s[2], s[3], s[4], s[5], s[6], s[7], s[8], s[9], s[10], s[11], s[12], ts, ts);
      }

      const insCase = db.prepare(
        `INSERT INTO dunning_cases (id, project_id, stripe_invoice_id, stripe_customer_id, stripe_subscription_id, customer_email, amount_cents, currency, status, current_step, failure_reason, opened_at, recovered_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'usd', ?, ?, ?, ?, ?, ?)`
      );
      insCase.run("dcase_seed_01", DEFAULT_PROJECT_ID, "in_1Q90Rec01", "cus_Q90Rec01", "sub_1Q90Rec01", "finance@harborgrid.io", 29900, "recovered", 2, "expired_card", iso(6), iso(3), iso(3));
      insCase.run("dcase_seed_02", DEFAULT_PROJECT_ID, "in_1Q88Rec02", "cus_Q88Rec02", "sub_1Q88Rec02", "ops@mintleaf.co", 19900, "recovered", 1, "insufficient_funds", iso(4), iso(2), iso(2));
      insCase.run("dcase_seed_03", DEFAULT_PROJECT_ID, "in_1Q95Open03", "cus_Q95Open03", "sub_1Q95Open03", "alex@parcelroute.app", 14900, "open", 1, "do_not_honor", iso(1), null, iso(1));

      const insWebhook = db.prepare(
        `INSERT INTO webhook_events (event_id, project_id, event_type, stripe_customer_id, stripe_invoice_id, stripe_subscription_id, amount_cents, status, payload_json, processed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'processed', ?, ?)`
      );
      insWebhook.run("evt_seed_paid_01", DEFAULT_PROJECT_ID, "invoice.paid", "cus_Q90Rec01", "in_1Q90Rec01", "sub_1Q90Rec01", 29900, JSON.stringify({ id: "evt_seed_paid_01", type: "invoice.paid" }), iso(3));
      insWebhook.run("evt_seed_fail_03", DEFAULT_PROJECT_ID, "invoice.payment_failed", "cus_Q95Open03", "in_1Q95Open03", "sub_1Q95Open03", 14900, JSON.stringify({ id: "evt_seed_fail_03", type: "invoice.payment_failed" }), iso(1));

      const insMail = db.prepare(
        `INSERT INTO email_outbox (id, project_id, dunning_case_id, event_id, to_email, step_number, subject, body, provider, provider_message_id, status, sent_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'local_outbox', ?, 'sent', ?)`
      );
      insMail.run("mail_seed_01", DEFAULT_PROJECT_ID, "dcase_seed_01", "evt_seed_fail_01", "finance@harborgrid.io", 1, "Quick heads-up: your Acme Cloud payment of $299 failed", "Hi finance@harborgrid.io,\n\nYour recent Stripe invoice (in_1Q90Rec01) for $299 didn't go through.\n\nUpdate your card: http://localhost:3101/dashboard?tab=dunning", "local_msg_01", iso(6));
      insMail.run("mail_seed_02", DEFAULT_PROJECT_ID, "dcase_seed_03", "evt_seed_fail_03", "alex@parcelroute.app", 1, "Quick heads-up: your Acme Cloud payment of $149 failed", "Hi alex@parcelroute.app,\n\nYour recent Stripe invoice (in_1Q95Open03) for $149 didn't go through.\n\nUpdate your card: http://localhost:3101/dashboard?tab=dunning", "local_msg_02", iso(1));
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function getDb(options?: { dbPath?: string; seedDemoHistory?: boolean }): DatabaseSync {
  if (dbInstance && !options?.dbPath) return dbInstance;
  const targetPath = resolveDbPath(options?.dbPath);
  if (dbInstance && currentDbPath === targetPath) return dbInstance;

  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
  if (targetPath !== ":memory:") fs.mkdirSync(path.dirname(targetPath), { recursive: true });

  const db = new DatabaseSync(targetPath);
  initSchema(db);
  seedInitialData(db, options?.seedDemoHistory ?? process.env.POTSTICKERS_SEED_DEMO !== "false");
  dbInstance = db;
  currentDbPath = targetPath;
  return db;
}

export function resetDbForTests(dbPath = ":memory:", seedDemoHistory = false): DatabaseSync {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
    currentDbPath = null;
  }
  return getDb({ dbPath, seedDemoHistory });
}

export function getProjectById(projectId: string): ProjectRecord | null {
  const db = getDb();
  const cache = getCache(db).projectById;
  const hit = cache.get(projectId);
  if (hit) return hit;
  const row = stmt(db, "SELECT * FROM projects WHERE id = ?").get(projectId) as unknown as ProjectRecord | undefined;
  if (row) cache.set(projectId, row);
  return row ?? null;
}

export function getDefaultProject(): ProjectRecord {
  const row = getProjectById(DEFAULT_PROJECT_ID);
  if (!row) throw new Error("Default project not initialized");
  return row;
}

export function getProjectByPublicKey(publicKey: string): ProjectRecord | null {
  const db = getDb();
  const cache = getCache(db).projectByPublicKey;
  const hit = cache.get(publicKey);
  if (hit) return hit;
  const row = stmt(db, "SELECT * FROM projects WHERE public_key = ?").get(publicKey) as unknown as ProjectRecord | undefined;
  if (row) cache.set(publicKey, row);
  return row ?? null;
}

export function getProjectByApiKeyHash(apiKeyHash: string): ProjectRecord | null {
  const db = getDb();
  const cache = getCache(db).projectByKeyHash;
  const hit = cache.get(apiKeyHash);
  if (hit) return hit;
  const row = stmt(db, "SELECT * FROM projects WHERE api_key_hash = ?").get(apiKeyHash) as unknown as ProjectRecord | undefined;
  if (row) cache.set(apiKeyHash, row);
  return row ?? null;
}

export function rotateProjectApiKey(projectId: string): { rawSecretKey: string; prefix: string; publicKey: string } {
  const db = getDb();
  const rawSecretKey = `sk_live_ps_${crypto.randomBytes(20).toString("hex")}`;
  const prefix = `${rawSecretKey.slice(0, 16)}...`;
  const publicKey = `pk_live_ps_${crypto.randomBytes(12).toString("hex")}`;
  stmt(db, "UPDATE projects SET api_key_hash = ?, api_key_prefix = ?, public_key = ? WHERE id = ?").run(
    hashSecret(rawSecretKey),
    prefix,
    publicKey,
    projectId
  );
  invalidateProjectCaches(db);
  return { rawSecretKey, prefix, publicKey };
}

export function listOfferRules(projectId = DEFAULT_PROJECT_ID): OfferRule[] {
  const db = getDb();
  const cache = getCache(db).offerRules;
  const hit = cache.get(projectId);
  if (hit) return hit;
  const rows = stmt(db, "SELECT * FROM offer_rules WHERE project_id = ? ORDER BY priority ASC, reason_code ASC").all(
    projectId
  ) as unknown as Array<Omit<OfferRule, "active"> & { active: number }>;
  const mapped = rows.map((r) => ({ ...r, active: Boolean(r.active) }));
  cache.set(projectId, mapped);
  return mapped;
}

export function upsertOfferRule(
  projectId: string,
  input: Omit<OfferRule, "id" | "project_id" | "priority" | "updated_at"> & { priority?: number }
): OfferRule {
  const db = getDb();
  const now = new Date().toISOString();
  const existing = stmt(db, "SELECT id, priority FROM offer_rules WHERE project_id = ? AND reason_code = ?").get(
    projectId,
    input.reason_code
  ) as { id: string; priority: number } | undefined;

  const id = existing?.id ?? `rule_${input.reason_code}_${crypto.randomBytes(4).toString("hex")}`;
  const priority = input.priority ?? existing?.priority ?? 10;

  stmt(
    db,
    `INSERT INTO offer_rules (id, project_id, reason_code, reason_label, offer_type, headline, description, cta_label, discount_percent, duration_months, pause_months, downgrade_plan_name, downgrade_price_cents, active, priority, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(project_id, reason_code) DO UPDATE SET
       reason_label = excluded.reason_label, offer_type = excluded.offer_type, headline = excluded.headline,
       description = excluded.description, cta_label = excluded.cta_label, discount_percent = excluded.discount_percent,
       duration_months = excluded.duration_months, pause_months = excluded.pause_months,
       downgrade_plan_name = excluded.downgrade_plan_name, downgrade_price_cents = excluded.downgrade_price_cents,
       active = excluded.active, priority = excluded.priority, updated_at = excluded.updated_at`
  ).run(
    id, projectId, input.reason_code, input.reason_label, input.offer_type, input.headline, input.description,
    input.cta_label, input.discount_percent, input.duration_months, input.pause_months,
    input.downgrade_plan_name, input.downgrade_price_cents, input.active ? 1 : 0, priority, now
  );

  getCache(db).offerRules.delete(projectId);
  return { ...input, id, project_id: projectId, priority, updated_at: now };
}

export function createCancelSession(input: {
  project_id: string;
  customer_id: string;
  customer_email: string;
  subscription_id: string;
  plan_name: string;
  mrr_cents: number;
  reason_code: ExitReasonCode;
  reason_note: string;
  offered_rule_id: string | null;
  offer_type: OfferType;
}): CancelSession {
  const db = getDb();
  const id = `cs_${crypto.randomBytes(8).toString("hex")}`;
  const now = new Date().toISOString();
  stmt(
    db,
    `INSERT INTO cancel_sessions (id, project_id, customer_id, customer_email, subscription_id, plan_name, mrr_cents, reason_code, reason_note, offered_rule_id, offer_type, outcome, saved_mrr_cents, stripe_action_mode, stripe_action_ref, created_at, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'started', 0, 'simulated', '', ?, NULL)`
  ).run(
    id, input.project_id, input.customer_id, input.customer_email, input.subscription_id,
    input.plan_name, input.mrr_cents, input.reason_code, input.reason_note,
    input.offered_rule_id, input.offer_type, now
  );
  return {
    ...input,
    id,
    outcome: "started",
    saved_mrr_cents: 0,
    stripe_action_mode: "simulated",
    stripe_action_ref: "",
    created_at: now,
    completed_at: null,
  };
}

export function getCancelSession(id: string): CancelSession | null {
  return (stmt(getDb(), "SELECT * FROM cancel_sessions WHERE id = ?").get(id) as unknown as CancelSession | undefined) ?? null;
}

/**
 * Atomic, monotonic state transition: `started` -> completed outcome.
 * Returns null if session does not exist or was already completed (prevents double-complete).
 */
export function completeCancelSession(input: {
  id: string;
  outcome: CancelOutcome;
  saved_mrr_cents: number;
  stripe_action_mode: "live" | "simulated";
  stripe_action_ref: string;
}): CancelSession | null {
  if (input.outcome === "started") throw new Error("Cannot complete cancel session into 'started' state");
  const now = new Date().toISOString();
  const row = stmt(
    getDb(),
    `UPDATE cancel_sessions SET
       outcome = ?, saved_mrr_cents = ?, stripe_action_mode = ?, stripe_action_ref = ?, completed_at = ?
     WHERE id = ? AND outcome = 'started'
     RETURNING *`
  ).get(input.outcome, input.saved_mrr_cents, input.stripe_action_mode, input.stripe_action_ref, now, input.id) as unknown as
    | CancelSession
    | undefined;
  return row ?? null;
}

export const listCancelSessions = (projectId = DEFAULT_PROJECT_ID, limit = 50): CancelSession[] =>
  stmt(getDb(), "SELECT * FROM cancel_sessions WHERE project_id = ? ORDER BY created_at DESC LIMIT ?").all(
    projectId,
    limit
  ) as unknown as CancelSession[];

export function listDunningRules(projectId = DEFAULT_PROJECT_ID): DunningRule[] {
  const db = getDb();
  const cache = getCache(db).dunningRules;
  const hit = cache.get(projectId);
  if (hit) return hit;
  const rows = stmt(db, "SELECT * FROM dunning_rules WHERE project_id = ? ORDER BY step_number ASC").all(
    projectId
  ) as unknown as Array<Omit<DunningRule, "active"> & { active: number }>;
  const mapped = rows.map((r) => ({ ...r, active: Boolean(r.active) }));
  cache.set(projectId, mapped);
  return mapped;
}

export function updateDunningRule(
  projectId: string,
  input: { step_number: 1 | 2 | 3; delay_days: number; subject: string; body_template: string; active: boolean }
): DunningRule {
  const db = getDb();
  const now = new Date().toISOString();
  const row = stmt(
    db,
    `UPDATE dunning_rules SET delay_days = ?, subject = ?, body_template = ?, active = ?, updated_at = ?
     WHERE project_id = ? AND step_number = ? RETURNING *`
  ).get(input.delay_days, input.subject, input.body_template, input.active ? 1 : 0, now, projectId, input.step_number) as unknown as Omit<DunningRule, "active"> & { active: number };
  getCache(db).dunningRules.delete(projectId);
  return { ...row, active: Boolean(row.active) };
}

export const listDunningCases = (projectId = DEFAULT_PROJECT_ID, limit = 50): DunningCase[] =>
  stmt(getDb(), "SELECT * FROM dunning_cases WHERE project_id = ? ORDER BY updated_at DESC LIMIT ?").all(
    projectId,
    limit
  ) as unknown as DunningCase[];

export const listWebhookEvents = (projectId = DEFAULT_PROJECT_ID, limit = 50): WebhookEventRecord[] =>
  stmt(getDb(), "SELECT * FROM webhook_events WHERE project_id = ? ORDER BY processed_at DESC LIMIT ?").all(
    projectId,
    limit
  ) as unknown as WebhookEventRecord[];

export const listEmailOutbox = (projectId = DEFAULT_PROJECT_ID, limit = 50): EmailOutboxItem[] =>
  stmt(getDb(), "SELECT * FROM email_outbox WHERE project_id = ? ORDER BY sent_at DESC LIMIT ?").all(
    projectId,
    limit
  ) as unknown as EmailOutboxItem[];

export function getDashboardMetrics(projectId = DEFAULT_PROJECT_ID): DashboardMetrics {
  const db = getDb();

  // O(1) read from ACID trigger-maintained rollup tables (max 6 reason rows + 1 dunning row)
  const reasonRows = stmt(
    db,
    "SELECT reason_code, total, saved, canceled, saved_mrr FROM project_reason_stats WHERE project_id = ?"
  ).all(projectId) as unknown as Array<{
    reason_code: ExitReasonCode;
    total: number;
    saved: number;
    canceled: number;
    saved_mrr: number;
  }>;

  let savedMrrCents = 0;
  let savedSessionsCount = 0;
  let canceledSessionsCount = 0;
  let totalCompletedSessions = 0;
  const aggByReason = new Map<ExitReasonCode, { total: number; saved: number; canceled: number }>();

  for (const row of reasonRows) {
    totalCompletedSessions += row.total;
    savedSessionsCount += row.saved;
    canceledSessionsCount += row.canceled;
    savedMrrCents += row.saved_mrr;
    aggByReason.set(row.reason_code, { total: row.total, saved: row.saved, canceled: row.canceled });
  }

  const reasonBreakdown: ReasonBreakdownItem[] = EXIT_REASONS.map((r) => {
    const b = aggByReason.get(r.code) ?? { total: 0, saved: 0, canceled: 0 };
    return {
      reason_code: r.code,
      label: r.label,
      total: b.total,
      saved: b.saved,
      canceled: b.canceled,
      save_rate: calculateSaveRate(b.saved, b.total),
    };
  }).sort((a, b) => b.total - a.total);

  const d = (stmt(
    db,
    "SELECT recovered_cents, recovered_count, open_count, at_risk_cents, emails_sent_count FROM project_dunning_stats WHERE project_id = ?"
  ).get(projectId) as unknown as {
    recovered_cents: number;
    recovered_count: number;
    open_count: number;
    at_risk_cents: number;
    emails_sent_count: number;
  } | undefined) ?? { recovered_cents: 0, recovered_count: 0, open_count: 0, at_risk_cents: 0, emails_sent_count: 0 };

  return {
    savedMrrCents,
    totalCompletedSessions,
    savedSessionsCount,
    canceledSessionsCount,
    saveRatePercent: calculateSaveRate(savedSessionsCount, totalCompletedSessions),
    recoveredDunningCents: d.recovered_cents,
    recoveredDunningCount: d.recovered_count,
    openDunningCount: d.open_count,
    atRiskDunningCents: d.at_risk_cents,
    emailsSentCount: d.emails_sent_count,
    reasonBreakdown,
  };
}
