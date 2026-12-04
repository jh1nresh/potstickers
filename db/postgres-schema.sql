-- Potstickers PostgreSQL Production Schema
-- Mirror of the embedded SQLite schema for teams self-hosting with PostgreSQL.

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  api_key_hash TEXT NOT NULL,
  api_key_prefix TEXT NOT NULL,
  public_key TEXT NOT NULL UNIQUE,
  webhook_secret TEXT NOT NULL,
  brand_color TEXT NOT NULL DEFAULT '#C84B31',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS offer_rules (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  reason_code TEXT NOT NULL,
  reason_label TEXT NOT NULL,
  offer_type TEXT NOT NULL CHECK (offer_type IN ('discount', 'pause', 'downgrade', 'feedback')),
  headline TEXT NOT NULL,
  description TEXT NOT NULL,
  cta_label TEXT NOT NULL,
  discount_percent INTEGER NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 95),
  duration_months INTEGER NOT NULL DEFAULT 0 CHECK (duration_months >= 0 AND duration_months <= 24),
  pause_months INTEGER NOT NULL DEFAULT 0 CHECK (pause_months >= 0 AND pause_months <= 6),
  downgrade_plan_name TEXT NOT NULL DEFAULT '',
  downgrade_price_cents INTEGER NOT NULL DEFAULT 0 CHECK (downgrade_price_cents >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  priority INTEGER NOT NULL DEFAULT 10,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, reason_code)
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
  offered_rule_id TEXT REFERENCES offer_rules(id) ON DELETE SET NULL,
  offer_type TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('started', 'saved_discount', 'saved_pause', 'saved_downgrade', 'saved_feedback', 'canceled')),
  saved_mrr_cents INTEGER NOT NULL DEFAULT 0 CHECK (
    saved_mrr_cents >= 0
    AND saved_mrr_cents <= mrr_cents
    AND (outcome NOT IN ('started', 'canceled') OR saved_mrr_cents = 0)
  ),
  stripe_action_mode TEXT NOT NULL DEFAULT 'simulated' CHECK (stripe_action_mode IN ('live', 'simulated')),
  stripe_action_ref TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ CHECK ((outcome = 'started' AND completed_at IS NULL) OR (outcome != 'started' AND completed_at IS NOT NULL))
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
  payload_json JSONB NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
  status TEXT NOT NULL CHECK (status IN ('open', 'recovered', 'canceled')),
  current_step INTEGER NOT NULL DEFAULT 0,
  failure_reason TEXT NOT NULL DEFAULT 'card_declined',
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recovered_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, stripe_invoice_id)
);

CREATE TABLE IF NOT EXISTS dunning_rules (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  step_number INTEGER NOT NULL CHECK (step_number IN (1, 2, 3)),
  delay_days INTEGER NOT NULL CHECK (delay_days >= 0 AND delay_days <= 30),
  subject TEXT NOT NULL,
  body_template TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, step_number)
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
  provider TEXT NOT NULL CHECK (provider IN ('resend', 'smtp', 'local_outbox')),
  provider_message_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'sent',
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (dunning_case_id, step_number)
);

CREATE INDEX IF NOT EXISTS idx_projects_api_key_hash ON projects(api_key_hash);
CREATE INDEX IF NOT EXISTS idx_offer_rules_project_prio ON offer_rules(project_id, priority, reason_code);
CREATE INDEX IF NOT EXISTS idx_cancel_sessions_project_created ON cancel_sessions(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cancel_sessions_metrics ON cancel_sessions(project_id, outcome, reason_code, saved_mrr_cents);
CREATE INDEX IF NOT EXISTS idx_dunning_cases_project_status ON dunning_cases(project_id, status, amount_cents);
CREATE INDEX IF NOT EXISTS idx_dunning_cases_project_updated ON dunning_cases(project_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_events_project_processed ON webhook_events(project_id, processed_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_events_invoice_type ON webhook_events(project_id, stripe_invoice_id, event_type);
CREATE INDEX IF NOT EXISTS idx_email_outbox_project_sent ON email_outbox(project_id, sent_at DESC);
