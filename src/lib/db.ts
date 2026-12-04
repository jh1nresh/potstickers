import { DatabaseSync } from "node:sqlite";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import {
  EXIT_REASONS,
  calculateSaveRate,
  isSavedOutcome,
} from "./retention";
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

export function hashSecret(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function resolveDbPath(overridePath?: string): string {
  const defaultPath = process.env.VERCEL
    ? "/tmp/potstickers/potstickers.db"
    : "./data/potstickers.db";
  const configured = overridePath ?? process.env.DATABASE_PATH?.trim() ?? defaultPath;
  const resolved = configured || defaultPath;
  if (resolved === ":memory:") return ":memory:";
  return path.isAbsolute(resolved) ? resolved : path.resolve(process.cwd(), resolved);
}

function initSchema(db: DatabaseSync): void {
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");

  db.exec(`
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
      offer_type TEXT NOT NULL,
      headline TEXT NOT NULL,
      description TEXT NOT NULL,
      cta_label TEXT NOT NULL,
      discount_percent INTEGER NOT NULL DEFAULT 0,
      duration_months INTEGER NOT NULL DEFAULT 0,
      pause_months INTEGER NOT NULL DEFAULT 0,
      downgrade_plan_name TEXT NOT NULL DEFAULT '',
      downgrade_price_cents INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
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
      mrr_cents INTEGER NOT NULL,
      reason_code TEXT NOT NULL,
      reason_note TEXT NOT NULL DEFAULT '',
      offered_rule_id TEXT,
      offer_type TEXT NOT NULL,
      outcome TEXT NOT NULL,
      saved_mrr_cents INTEGER NOT NULL DEFAULT 0,
      stripe_action_mode TEXT NOT NULL DEFAULT 'simulated',
      stripe_action_ref TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS webhook_events (
      event_id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      stripe_customer_id TEXT NOT NULL DEFAULT '',
      stripe_invoice_id TEXT NOT NULL DEFAULT '',
      stripe_subscription_id TEXT NOT NULL DEFAULT '',
      amount_cents INTEGER NOT NULL DEFAULT 0,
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
      amount_cents INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'usd',
      status TEXT NOT NULL,
      current_step INTEGER NOT NULL DEFAULT 0,
      failure_reason TEXT NOT NULL DEFAULT 'card_declined',
      opened_at TEXT NOT NULL,
      recovered_at TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE(project_id, stripe_invoice_id)
    );

    CREATE TABLE IF NOT EXISTS dunning_rules (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      step_number INTEGER NOT NULL,
      delay_days INTEGER NOT NULL,
      subject TEXT NOT NULL,
      body_template TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      UNIQUE(project_id, step_number)
    );

    CREATE TABLE IF NOT EXISTS email_outbox (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      dunning_case_id TEXT NOT NULL REFERENCES dunning_cases(id) ON DELETE CASCADE,
      event_id TEXT NOT NULL DEFAULT '',
      to_email TEXT NOT NULL,
      step_number INTEGER NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'local_outbox',
      provider_message_id TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'sent',
      sent_at TEXT NOT NULL,
      UNIQUE(dunning_case_id, step_number)
    );
  `);
}

function seedInitialData(db: DatabaseSync, includeDemoHistory: boolean): void {
  const existing = db.prepare("SELECT id FROM projects WHERE id = ?").get(DEFAULT_PROJECT_ID);
  if (existing) return;

  const now = new Date();
  const iso = (daysAgo: number, hoursAgo = 0) =>
    new Date(now.getTime() - (daysAgo * 24 + hoursAgo) * 3600 * 1000).toISOString();

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim() || DEFAULT_WEBHOOK_SECRET;
  const secretKey = process.env.POTSTICKERS_ADMIN_TOKEN?.trim() || DEFAULT_SECRET_KEY;

  db.prepare(
    `INSERT INTO projects (id, name, api_key_hash, api_key_prefix, public_key, webhook_secret, brand_color, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    DEFAULT_PROJECT_ID,
    "Acme Cloud",
    hashSecret(secretKey),
    secretKey.slice(0, 14) + "...",
    DEFAULT_PUBLIC_KEY,
    webhookSecret,
    "#C84B31",
    iso(30)
  );

  const defaultOfferRules: Array<{
    id: string;
    reason_code: ExitReasonCode;
    reason_label: string;
    offer_type: OfferType;
    headline: string;
    description: string;
    cta_label: string;
    discount_percent: number;
    duration_months: number;
    pause_months: number;
    downgrade_plan_name: string;
    downgrade_price_cents: number;
    priority: number;
  }> = [
    {
      id: "rule_too_expensive",
      reason_code: "too_expensive",
      reason_label: "Too expensive for our current budget",
      offer_type: "discount",
      headline: "Keep your workspace for 30% off the next 3 months",
      description:
        "Budgets fluctuate. Apply an automatic 30% Stripe coupon for your next 3 billing cycles — keep all your data and workflows intact.",
      cta_label: "Apply 30% off for 3 months",
      discount_percent: 30,
      duration_months: 3,
      pause_months: 0,
      downgrade_plan_name: "",
      downgrade_price_cents: 0,
      priority: 1,
    },
    {
      id: "rule_temporary_pause",
      reason_code: "temporary_pause",
      reason_label: "Taking a temporary break",
      offer_type: "pause",
      headline: "Pause your subscription for 1 month — $0 billed",
      description:
        "Don't lose your settings or history. We'll pause billing in Stripe for 1 month and resume automatically when you're back.",
      cta_label: "Pause billing for 1 month",
      discount_percent: 0,
      duration_months: 0,
      pause_months: 1,
      downgrade_plan_name: "",
      downgrade_price_cents: 0,
      priority: 2,
    },
    {
      id: "rule_missing_features",
      reason_code: "missing_features",
      reason_label: "Missing features we need",
      offer_type: "feedback",
      headline: "Book a 15-min roadmap call + get 1 month credited",
      description:
        "Our engineering founder ships customer requests weekly. Share the missing capability and stay on while we prioritize it for you.",
      cta_label: "Keep plan & unlock founder credit",
      discount_percent: 20,
      duration_months: 1,
      pause_months: 0,
      downgrade_plan_name: "",
      downgrade_price_cents: 0,
      priority: 3,
    },
    {
      id: "rule_switching_competitor",
      reason_code: "switching_competitor",
      reason_label: "Switching to another tool",
      offer_type: "discount",
      headline: "Stay for 40% off for 2 months while you compare",
      description:
        "Migrations take time. Keep your active workspace running at 40% off so your team isn't rushed into an irreversible cutover.",
      cta_label: "Claim 40% off for 2 months",
      discount_percent: 40,
      duration_months: 2,
      pause_months: 0,
      downgrade_plan_name: "",
      downgrade_price_cents: 0,
      priority: 4,
    },
    {
      id: "rule_technical_issues",
      reason_code: "technical_issues",
      reason_label: "Ran into bugs or technical issues",
      offer_type: "feedback",
      headline: "Priority engineering fix + 50% off this month",
      description:
        "We take reliability seriously. Let our team jump directly on the bug today and credit your current billing cycle.",
      cta_label: "Escalate to engineering & stay",
      discount_percent: 50,
      duration_months: 1,
      pause_months: 0,
      downgrade_plan_name: "",
      downgrade_price_cents: 0,
      priority: 5,
    },
    {
      id: "rule_other",
      reason_code: "other",
      reason_label: "Other reason",
      offer_type: "downgrade",
      headline: "Drop down to Starter Lite ($19/mo) instead of canceling",
      description:
        "Keep your workspace active, preserve all saved exports, and downgrade to our lightweight maintenance plan.",
      cta_label: "Switch to Starter Lite ($19/mo)",
      discount_percent: 0,
      duration_months: 0,
      pause_months: 0,
      downgrade_plan_name: "Starter Lite",
      downgrade_price_cents: 1900,
      priority: 6,
    },
  ];

  const insertRule = db.prepare(
    `INSERT INTO offer_rules (
      id, project_id, reason_code, reason_label, offer_type, headline, description,
      cta_label, discount_percent, duration_months, pause_months, downgrade_plan_name,
      downgrade_price_cents, active, priority, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );

  for (const r of defaultOfferRules) {
    insertRule.run(
      r.id,
      DEFAULT_PROJECT_ID,
      r.reason_code,
      r.reason_label,
      r.offer_type,
      r.headline,
      r.description,
      r.cta_label,
      r.discount_percent,
      r.duration_months,
      r.pause_months,
      r.downgrade_plan_name,
      r.downgrade_price_cents,
      r.priority,
      iso(14)
    );
  }

  const defaultDunningRules = [
    {
      id: "dun_step_1",
      step_number: 1,
      delay_days: 0,
      subject: "Quick heads-up: your {{company_name}} payment of {{amount}} failed",
      body_template:
        "Hi {{customer_email}},\n\nYour recent Stripe invoice ({{invoice_id}}) for {{amount}} didn't go through — usually just an expired card or bank limit.\n\nUpdate your payment method in 30 seconds to keep your workspace active:\n{{update_payment_url}}\n\nNo action needed if you already updated your card.",
    },
    {
      id: "dun_step_2",
      step_number: 2,
      delay_days: 3,
      subject: "Reminder: update your card to avoid interruption ({{amount}})",
      body_template:
        "Hi {{customer_email}},\n\nStripe will retry invoice {{invoice_id}} ({{amount}}) soon. Please refresh your billing details so your team doesn't lose access:\n{{update_payment_url}}\n\nReply directly to this email if you need an invoice copy or billing extension.",
    },
    {
      id: "dun_step_3",
      step_number: 3,
      delay_days: 7,
      subject: "Final notice: {{company_name}} subscription pauses tomorrow",
      body_template:
        "Hi {{customer_email}},\n\nThis is our final reminder for unpaid invoice {{invoice_id}} ({{amount}}). Update your card today to keep your subscription uninterrupted:\n{{update_payment_url}}\n\nWe're here if anything looks off.",
    },
  ];

  const insertDunningRule = db.prepare(
    `INSERT INTO dunning_rules (id, project_id, step_number, delay_days, subject, body_template, active, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
  );
  for (const dr of defaultDunningRules) {
    insertDunningRule.run(
      dr.id,
      DEFAULT_PROJECT_ID,
      dr.step_number,
      dr.delay_days,
      dr.subject,
      dr.body_template,
      iso(14)
    );
  }

  if (!includeDemoHistory) return;

  // Realistic seeded history so founder dashboard immediately demonstrates value
  const seedSessions: Array<{
    id: string;
    customer_id: string;
    customer_email: string;
    subscription_id: string;
    plan_name: string;
    mrr_cents: number;
    reason_code: ExitReasonCode;
    reason_note: string;
    rule_id: string;
    offer_type: OfferType;
    outcome: CancelOutcome;
    saved_mrr_cents: number;
    ref: string;
    daysAgo: number;
  }> = [
    {
      id: "cs_seed_01",
      customer_id: "cus_Q91aL",
      customer_email: "maya@northstarlabs.io",
      subscription_id: "sub_1Q91aL",
      plan_name: "Growth Plan",
      mrr_cents: 19900,
      reason_code: "too_expensive",
      reason_note: "Q4 budget freeze until January",
      rule_id: "rule_too_expensive",
      offer_type: "discount",
      outcome: "saved_discount",
      saved_mrr_cents: 13930,
      ref: "sim_cpn_30pct_3mo_01",
      daysAgo: 1,
    },
    {
      id: "cs_seed_02",
      customer_id: "cus_Q84kM",
      customer_email: "daniel@fieldwork.co",
      subscription_id: "sub_1Q84kM",
      plan_name: "Pro Plan",
      mrr_cents: 9900,
      reason_code: "temporary_pause",
      reason_note: "Between client campaigns this month",
      rule_id: "rule_temporary_pause",
      offer_type: "pause",
      outcome: "saved_pause",
      saved_mrr_cents: 9900,
      ref: "sim_pause_1mo_02",
      daysAgo: 2,
    },
    {
      id: "cs_seed_03",
      customer_id: "cus_Q77pX",
      customer_email: "elena@kestrelops.dev",
      subscription_id: "sub_1Q77pX",
      plan_name: "Scale Plan",
      mrr_cents: 29900,
      reason_code: "switching_competitor",
      reason_note: "Testing an all-in-one suite",
      rule_id: "rule_switching_competitor",
      offer_type: "discount",
      outcome: "canceled",
      saved_mrr_cents: 0,
      ref: "sim_cancel_03",
      daysAgo: 3,
    },
    {
      id: "cs_seed_04",
      customer_id: "cus_Q71zN",
      customer_email: "samir@verveanalytics.com",
      subscription_id: "sub_1Q71zN",
      plan_name: "Growth Plan",
      mrr_cents: 19900,
      reason_code: "too_expensive",
      reason_note: "Seat count dropped by half",
      rule_id: "rule_too_expensive",
      offer_type: "discount",
      outcome: "saved_discount",
      saved_mrr_cents: 13930,
      ref: "sim_cpn_30pct_3mo_04",
      daysAgo: 4,
    },
    {
      id: "cs_seed_05",
      customer_id: "cus_Q68tR",
      customer_email: "hannah@studioframe.design",
      subscription_id: "sub_1Q68tR",
      plan_name: "Pro Plan",
      mrr_cents: 9900,
      reason_code: "missing_features",
      reason_note: "Need Slack alerts for webhook retries",
      rule_id: "rule_missing_features",
      offer_type: "feedback",
      outcome: "saved_feedback",
      saved_mrr_cents: 9900,
      ref: "sim_feedback_05",
      daysAgo: 5,
    },
    {
      id: "cs_seed_06",
      customer_id: "cus_Q61wQ",
      customer_email: "lucas@foundrypay.com",
      subscription_id: "sub_1Q61wQ",
      plan_name: "Pro Plan",
      mrr_cents: 9900,
      reason_code: "technical_issues",
      reason_note: "CSV export timed out on 50k rows",
      rule_id: "rule_technical_issues",
      offer_type: "feedback",
      outcome: "saved_feedback",
      saved_mrr_cents: 9900,
      ref: "sim_feedback_06",
      daysAgo: 6,
    },
    {
      id: "cs_seed_07",
      customer_id: "cus_Q55bV",
      customer_email: "rachel@oakridge.io",
      subscription_id: "sub_1Q55bV",
      plan_name: "Growth Plan",
      mrr_cents: 19900,
      reason_code: "other",
      reason_note: "Wrapping up seasonal project",
      rule_id: "rule_other",
      offer_type: "downgrade",
      outcome: "saved_downgrade",
      saved_mrr_cents: 1900,
      ref: "sim_downgrade_07",
      daysAgo: 8,
    },
    {
      id: "cs_seed_08",
      customer_id: "cus_Q49cS",
      customer_email: "owen@meridianpress.co",
      subscription_id: "sub_1Q49cS",
      plan_name: "Pro Plan",
      mrr_cents: 9900,
      reason_code: "missing_features",
      reason_note: "Need SSO SAML support",
      rule_id: "rule_missing_features",
      offer_type: "feedback",
      outcome: "canceled",
      saved_mrr_cents: 0,
      ref: "sim_cancel_08",
      daysAgo: 9,
    },
    {
      id: "cs_seed_09",
      customer_id: "cus_Q42mJ",
      customer_email: "priya@brightcart.shop",
      subscription_id: "sub_1Q42mJ",
      plan_name: "Scale Plan",
      mrr_cents: 29900,
      reason_code: "too_expensive",
      reason_note: "Looking to trim SaaS burn",
      rule_id: "rule_too_expensive",
      offer_type: "discount",
      outcome: "saved_discount",
      saved_mrr_cents: 20930,
      ref: "sim_cpn_30pct_3mo_09",
      daysAgo: 11,
    },
    {
      id: "cs_seed_10",
      customer_id: "cus_Q33dK",
      customer_email: "ben@cobaltdev.net",
      subscription_id: "sub_1Q33dK",
      plan_name: "Pro Plan",
      mrr_cents: 9900,
      reason_code: "temporary_pause",
      reason_note: "Pausing during team offsite",
      rule_id: "rule_temporary_pause",
      offer_type: "pause",
      outcome: "canceled",
      saved_mrr_cents: 0,
      ref: "sim_cancel_10",
      daysAgo: 12,
    },
  ];

  const insertSession = db.prepare(
    `INSERT INTO cancel_sessions (
      id, project_id, customer_id, customer_email, subscription_id, plan_name,
      mrr_cents, reason_code, reason_note, offered_rule_id, offer_type, outcome,
      saved_mrr_cents, stripe_action_mode, stripe_action_ref, created_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'simulated', ?, ?, ?)`
  );

  for (const s of seedSessions) {
    const ts = iso(s.daysAgo, 3);
    insertSession.run(
      s.id,
      DEFAULT_PROJECT_ID,
      s.customer_id,
      s.customer_email,
      s.subscription_id,
      s.plan_name,
      s.mrr_cents,
      s.reason_code,
      s.reason_note,
      s.rule_id,
      s.offer_type,
      s.outcome,
      s.saved_mrr_cents,
      s.ref,
      ts,
      ts
    );
  }

  // Seed dunning cases + webhook events + email outbox
  const insertCase = db.prepare(
    `INSERT INTO dunning_cases (
      id, project_id, stripe_invoice_id, stripe_customer_id, stripe_subscription_id,
      customer_email, amount_cents, currency, status, current_step, failure_reason,
      opened_at, recovered_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'usd', ?, ?, ?, ?, ?, ?)`
  );

  insertCase.run(
    "dcase_seed_01",
    DEFAULT_PROJECT_ID,
    "in_1Q90Rec01",
    "cus_Q90Rec01",
    "sub_1Q90Rec01",
    "finance@harborgrid.io",
    29900,
    "recovered",
    2,
    "expired_card",
    iso(6),
    iso(3),
    iso(3)
  );
  insertCase.run(
    "dcase_seed_02",
    DEFAULT_PROJECT_ID,
    "in_1Q88Rec02",
    "cus_Q88Rec02",
    "sub_1Q88Rec02",
    "ops@mintleaf.co",
    19900,
    "recovered",
    1,
    "insufficient_funds",
    iso(4),
    iso(2),
    iso(2)
  );
  insertCase.run(
    "dcase_seed_03",
    DEFAULT_PROJECT_ID,
    "in_1Q95Open03",
    "cus_Q95Open03",
    "sub_1Q95Open03",
    "alex@parcelroute.app",
    14900,
    "open",
    1,
    "do_not_honor",
    iso(1),
    null,
    iso(1)
  );

  const insertWebhook = db.prepare(
    `INSERT INTO webhook_events (
      event_id, project_id, event_type, stripe_customer_id, stripe_invoice_id,
      stripe_subscription_id, amount_cents, status, payload_json, processed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'processed', ?, ?)`
  );
  insertWebhook.run(
    "evt_seed_paid_01",
    DEFAULT_PROJECT_ID,
    "invoice.paid",
    "cus_Q90Rec01",
    "in_1Q90Rec01",
    "sub_1Q90Rec01",
    29900,
    JSON.stringify({ id: "evt_seed_paid_01", type: "invoice.paid" }),
    iso(3)
  );
  insertWebhook.run(
    "evt_seed_fail_03",
    DEFAULT_PROJECT_ID,
    "invoice.payment_failed",
    "cus_Q95Open03",
    "in_1Q95Open03",
    "sub_1Q95Open03",
    14900,
    JSON.stringify({ id: "evt_seed_fail_03", type: "invoice.payment_failed" }),
    iso(1)
  );

  const insertEmail = db.prepare(
    `INSERT INTO email_outbox (
      id, project_id, dunning_case_id, event_id, to_email, step_number, subject,
      body, provider, provider_message_id, status, sent_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'local_outbox', ?, 'sent', ?)`
  );
  insertEmail.run(
    "mail_seed_01",
    DEFAULT_PROJECT_ID,
    "dcase_seed_01",
    "evt_seed_fail_01",
    "finance@harborgrid.io",
    1,
    "Quick heads-up: your Acme Cloud payment of $299 failed",
    "Hi finance@harborgrid.io,\n\nYour recent Stripe invoice (in_1Q90Rec01) for $299 didn't go through.\n\nUpdate your card: http://localhost:3101/dashboard?tab=dunning",
    "local_msg_01",
    iso(6)
  );
  insertEmail.run(
    "mail_seed_02",
    DEFAULT_PROJECT_ID,
    "dcase_seed_03",
    "evt_seed_fail_03",
    "alex@parcelroute.app",
    1,
    "Quick heads-up: your Acme Cloud payment of $149 failed",
    "Hi alex@parcelroute.app,\n\nYour recent Stripe invoice (in_1Q95Open03) for $149 didn't go through.\n\nUpdate your card: http://localhost:3101/dashboard?tab=dunning",
    "local_msg_02",
    iso(1)
  );
}

export function getDb(options?: { dbPath?: string; seedDemoHistory?: boolean }): DatabaseSync {
  if (dbInstance && !options?.dbPath) {
    return dbInstance;
  }

  const targetPath = resolveDbPath(options?.dbPath);
  if (dbInstance && currentDbPath === targetPath) {
    return dbInstance;
  }

  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }

  if (targetPath !== ":memory:") {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  initSchema(db);
  const includeHistory =
    options?.seedDemoHistory ?? process.env.POTSTICKERS_SEED_DEMO !== "false";
  seedInitialData(db, includeHistory);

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

// --- Repository helpers ---

export function getDefaultProject(): ProjectRecord {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM projects WHERE id = ?")
    .get(DEFAULT_PROJECT_ID) as unknown as ProjectRecord | undefined;
  if (!row) {
    throw new Error("Default project not initialized");
  }
  return row;
}

export function getProjectByPublicKey(publicKey: string): ProjectRecord | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM projects WHERE public_key = ?")
    .get(publicKey) as unknown as ProjectRecord | undefined;
  return row ?? null;
}

export function rotateProjectApiKey(projectId: string): {
  rawSecretKey: string;
  prefix: string;
  publicKey: string;
} {
  const db = getDb();
  const rawSecretKey = `sk_live_ps_${crypto.randomBytes(20).toString("hex")}`;
  const prefix = `${rawSecretKey.slice(0, 16)}...`;
  const publicKey = `pk_live_ps_${crypto.randomBytes(12).toString("hex")}`;
  db.prepare(
    "UPDATE projects SET api_key_hash = ?, api_key_prefix = ?, public_key = ? WHERE id = ?"
  ).run(hashSecret(rawSecretKey), prefix, publicKey, projectId);
  return { rawSecretKey, prefix, publicKey };
}

export function listOfferRules(projectId = DEFAULT_PROJECT_ID): OfferRule[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM offer_rules WHERE project_id = ? ORDER BY priority ASC, reason_code ASC")
    .all(projectId) as unknown as Array<Omit<OfferRule, "active"> & { active: number }>;

  return rows.map((r) => ({ ...r, active: Boolean(r.active) }));
}

export function upsertOfferRule(
  projectId: string,
  input: {
    reason_code: ExitReasonCode;
    reason_label: string;
    offer_type: OfferType;
    headline: string;
    description: string;
    cta_label: string;
    discount_percent: number;
    duration_months: number;
    pause_months: number;
    downgrade_plan_name: string;
    downgrade_price_cents: number;
    active: boolean;
    priority?: number;
  }
): OfferRule {
  const db = getDb();
  const now = new Date().toISOString();
  const existing = db
    .prepare("SELECT id, priority FROM offer_rules WHERE project_id = ? AND reason_code = ?")
    .get(projectId, input.reason_code) as { id: string; priority: number } | undefined;

  const id = existing?.id ?? `rule_${input.reason_code}_${crypto.randomBytes(4).toString("hex")}`;
  const priority = input.priority ?? existing?.priority ?? 10;

  if (existing) {
    db.prepare(
      `UPDATE offer_rules SET
        reason_label = ?, offer_type = ?, headline = ?, description = ?, cta_label = ?,
        discount_percent = ?, duration_months = ?, pause_months = ?,
        downgrade_plan_name = ?, downgrade_price_cents = ?, active = ?, priority = ?, updated_at = ?
      WHERE id = ?`
    ).run(
      input.reason_label,
      input.offer_type,
      input.headline,
      input.description,
      input.cta_label,
      input.discount_percent,
      input.duration_months,
      input.pause_months,
      input.downgrade_plan_name,
      input.downgrade_price_cents,
      input.active ? 1 : 0,
      priority,
      now,
      id
    );
  } else {
    db.prepare(
      `INSERT INTO offer_rules (
        id, project_id, reason_code, reason_label, offer_type, headline, description,
        cta_label, discount_percent, duration_months, pause_months, downgrade_plan_name,
        downgrade_price_cents, active, priority, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      projectId,
      input.reason_code,
      input.reason_label,
      input.offer_type,
      input.headline,
      input.description,
      input.cta_label,
      input.discount_percent,
      input.duration_months,
      input.pause_months,
      input.downgrade_plan_name,
      input.downgrade_price_cents,
      input.active ? 1 : 0,
      priority,
      now
    );
  }

  const saved = db.prepare("SELECT * FROM offer_rules WHERE id = ?").get(id) as unknown as Omit<
    OfferRule,
    "active"
  > & { active: number };
  return { ...saved, active: Boolean(saved.active) };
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
  db.prepare(
    `INSERT INTO cancel_sessions (
      id, project_id, customer_id, customer_email, subscription_id, plan_name,
      mrr_cents, reason_code, reason_note, offered_rule_id, offer_type, outcome,
      saved_mrr_cents, stripe_action_mode, stripe_action_ref, created_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'started', 0, 'simulated', '', ?, NULL)`
  ).run(
    id,
    input.project_id,
    input.customer_id,
    input.customer_email,
    input.subscription_id,
    input.plan_name,
    input.mrr_cents,
    input.reason_code,
    input.reason_note,
    input.offered_rule_id,
    input.offer_type,
    now
  );
  return db
    .prepare("SELECT * FROM cancel_sessions WHERE id = ?")
    .get(id) as unknown as CancelSession;
}

export function getCancelSession(id: string): CancelSession | null {
  const db = getDb();
  return (
    (db.prepare("SELECT * FROM cancel_sessions WHERE id = ?").get(id) as unknown as
      | CancelSession
      | undefined) ?? null
  );
}

export function completeCancelSession(input: {
  id: string;
  outcome: CancelOutcome;
  saved_mrr_cents: number;
  stripe_action_mode: "live" | "simulated";
  stripe_action_ref: string;
}): CancelSession {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE cancel_sessions SET
      outcome = ?, saved_mrr_cents = ?, stripe_action_mode = ?,
      stripe_action_ref = ?, completed_at = ?
     WHERE id = ?`
  ).run(
    input.outcome,
    input.saved_mrr_cents,
    input.stripe_action_mode,
    input.stripe_action_ref,
    now,
    input.id
  );
  return db
    .prepare("SELECT * FROM cancel_sessions WHERE id = ?")
    .get(input.id) as unknown as CancelSession;
}

export function listCancelSessions(projectId = DEFAULT_PROJECT_ID, limit = 50): CancelSession[] {
  const db = getDb();
  return db
    .prepare(
      "SELECT * FROM cancel_sessions WHERE project_id = ? ORDER BY created_at DESC LIMIT ?"
    )
    .all(projectId, limit) as unknown as CancelSession[];
}

export function listDunningRules(projectId = DEFAULT_PROJECT_ID): DunningRule[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM dunning_rules WHERE project_id = ? ORDER BY step_number ASC")
    .all(projectId) as unknown as Array<Omit<DunningRule, "active"> & { active: number }>;
  return rows.map((r) => ({ ...r, active: Boolean(r.active) }));
}

export function updateDunningRule(
  projectId: string,
  input: {
    step_number: 1 | 2 | 3;
    delay_days: number;
    subject: string;
    body_template: string;
    active: boolean;
  }
): DunningRule {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE dunning_rules SET delay_days = ?, subject = ?, body_template = ?, active = ?, updated_at = ?
     WHERE project_id = ? AND step_number = ?`
  ).run(
    input.delay_days,
    input.subject,
    input.body_template,
    input.active ? 1 : 0,
    now,
    projectId,
    input.step_number
  );
  const row = db
    .prepare("SELECT * FROM dunning_rules WHERE project_id = ? AND step_number = ?")
    .get(projectId, input.step_number) as unknown as Omit<DunningRule, "active"> & {
    active: number;
  };
  return { ...row, active: Boolean(row.active) };
}

export function listDunningCases(projectId = DEFAULT_PROJECT_ID, limit = 50): DunningCase[] {
  const db = getDb();
  return db
    .prepare("SELECT * FROM dunning_cases WHERE project_id = ? ORDER BY updated_at DESC LIMIT ?")
    .all(projectId, limit) as unknown as DunningCase[];
}

export function listWebhookEvents(projectId = DEFAULT_PROJECT_ID, limit = 50): WebhookEventRecord[] {
  const db = getDb();
  return db
    .prepare(
      "SELECT * FROM webhook_events WHERE project_id = ? ORDER BY processed_at DESC LIMIT ?"
    )
    .all(projectId, limit) as unknown as WebhookEventRecord[];
}

export function listEmailOutbox(projectId = DEFAULT_PROJECT_ID, limit = 50): EmailOutboxItem[] {
  const db = getDb();
  return db
    .prepare("SELECT * FROM email_outbox WHERE project_id = ? ORDER BY sent_at DESC LIMIT ?")
    .all(projectId, limit) as unknown as EmailOutboxItem[];
}

export function getDashboardMetrics(projectId = DEFAULT_PROJECT_ID): DashboardMetrics {
  const db = getDb();
  const sessions = db
    .prepare("SELECT * FROM cancel_sessions WHERE project_id = ? AND outcome != 'started'")
    .all(projectId) as unknown as CancelSession[];

  let savedMrrCents = 0;
  let savedSessionsCount = 0;
  let canceledSessionsCount = 0;

  const breakdownMap = new Map<
    ExitReasonCode,
    { total: number; saved: number; canceled: number }
  >();
  for (const r of EXIT_REASONS) {
    breakdownMap.set(r.code, { total: 0, saved: 0, canceled: 0 });
  }

  for (const s of sessions) {
    const bucket = breakdownMap.get(s.reason_code) ?? { total: 0, saved: 0, canceled: 0 };
    bucket.total += 1;
    if (isSavedOutcome(s.outcome)) {
      savedSessionsCount += 1;
      savedMrrCents += s.saved_mrr_cents;
      bucket.saved += 1;
    } else if (s.outcome === "canceled") {
      canceledSessionsCount += 1;
      bucket.canceled += 1;
    }
    breakdownMap.set(s.reason_code, bucket);
  }

  const reasonBreakdown: ReasonBreakdownItem[] = EXIT_REASONS.map((r) => {
    const b = breakdownMap.get(r.code) ?? { total: 0, saved: 0, canceled: 0 };
    return {
      reason_code: r.code,
      label: r.label,
      total: b.total,
      saved: b.saved,
      canceled: b.canceled,
      save_rate: calculateSaveRate(b.saved, b.total),
    };
  }).sort((a, b) => b.total - a.total);

  const dunningCases = db
    .prepare("SELECT * FROM dunning_cases WHERE project_id = ?")
    .all(projectId) as unknown as DunningCase[];

  let recoveredDunningCents = 0;
  let recoveredDunningCount = 0;
  let openDunningCount = 0;
  let atRiskDunningCents = 0;

  for (const c of dunningCases) {
    if (c.status === "recovered") {
      recoveredDunningCents += c.amount_cents;
      recoveredDunningCount += 1;
    } else if (c.status === "open") {
      openDunningCount += 1;
      atRiskDunningCents += c.amount_cents;
    }
  }

  const emailCountRow = db
    .prepare("SELECT COUNT(*) as count FROM email_outbox WHERE project_id = ?")
    .get(projectId) as { count: number };

  const totalCompletedSessions = sessions.length;

  return {
    savedMrrCents,
    totalCompletedSessions,
    savedSessionsCount,
    canceledSessionsCount,
    saveRatePercent: calculateSaveRate(savedSessionsCount, totalCompletedSessions),
    recoveredDunningCents,
    recoveredDunningCount,
    openDunningCount,
    atRiskDunningCents,
    emailsSentCount: emailCountRow.count,
    reasonBreakdown,
  };
}
