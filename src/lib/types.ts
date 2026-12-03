export type ExitReasonCode =
  | "too_expensive"
  | "missing_features"
  | "switching_competitor"
  | "temporary_pause"
  | "technical_issues"
  | "other";

export type OfferType = "discount" | "pause" | "downgrade" | "feedback";

export type CancelOutcome =
  | "started"
  | "saved_discount"
  | "saved_pause"
  | "saved_downgrade"
  | "saved_feedback"
  | "canceled";

export interface ExitReasonMeta {
  code: ExitReasonCode;
  label: string;
  helper: string;
}

export interface ProjectRecord {
  id: string;
  name: string;
  api_key_hash: string;
  api_key_prefix: string;
  public_key: string;
  webhook_secret: string;
  brand_color: string;
  created_at: string;
}

export interface OfferRule {
  id: string;
  project_id: string;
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
  priority: number;
  updated_at: string;
}

export interface CancelSession {
  id: string;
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
  outcome: CancelOutcome;
  saved_mrr_cents: number;
  stripe_action_mode: "live" | "simulated";
  stripe_action_ref: string;
  created_at: string;
  completed_at: string | null;
}

export interface DunningRule {
  id: string;
  project_id: string;
  step_number: 1 | 2 | 3;
  delay_days: number;
  subject: string;
  body_template: string;
  active: boolean;
  updated_at: string;
}

export interface DunningCase {
  id: string;
  project_id: string;
  stripe_invoice_id: string;
  stripe_customer_id: string;
  stripe_subscription_id: string;
  customer_email: string;
  amount_cents: number;
  currency: string;
  status: "open" | "recovered" | "canceled";
  current_step: number;
  failure_reason: string;
  opened_at: string;
  recovered_at: string | null;
  updated_at: string;
}

export interface WebhookEventRecord {
  event_id: string;
  project_id: string;
  event_type: string;
  stripe_customer_id: string;
  stripe_invoice_id: string;
  stripe_subscription_id: string;
  amount_cents: number;
  status: string;
  payload_json: string;
  processed_at: string;
}

export interface EmailOutboxItem {
  id: string;
  project_id: string;
  dunning_case_id: string;
  event_id: string;
  to_email: string;
  step_number: 1 | 2 | 3;
  subject: string;
  body: string;
  provider: "resend" | "smtp" | "local_outbox";
  provider_message_id: string;
  status: string;
  sent_at: string;
}

export interface ReasonBreakdownItem {
  reason_code: ExitReasonCode;
  label: string;
  total: number;
  saved: number;
  canceled: number;
  save_rate: number;
}

export interface DashboardMetrics {
  savedMrrCents: number;
  totalCompletedSessions: number;
  savedSessionsCount: number;
  canceledSessionsCount: number;
  saveRatePercent: number;
  recoveredDunningCents: number;
  recoveredDunningCount: number;
  openDunningCount: number;
  atRiskDunningCents: number;
  emailsSentCount: number;
  reasonBreakdown: ReasonBreakdownItem[];
}
