# Potstickers Launch Playbook

Ready-to-post launch copy for X/Twitter, Hacker News (Show HN), and `r/selfhosted`.

---

## 1. X / Twitter Launch Thread

**Tweet 1 (Hook)**
Stop paying $250/mo for Churnkey just to show a cancel modal and send 3 failed-payment emails.

I just open-sourced **Potstickers** — a drop-in Stripe cancel flow, retention offer engine, and idempotent dunning tool.

Free to self-host (AGPL-3.0). 60-second Docker setup.
Live demo: https://potstickers.jeezlabs.io
GitHub: https://github.com/jh1nresh/potstickers

**Tweet 2 (The Problem)**
Retention tools shouldn't tax the MRR they save.

When your SaaS hits $20k–$50k MRR, paying $3,000–$5,400/yr to a closed-source widget that applies a Stripe coupon feels ridiculous.

So I built the exact three loops that actually move net revenue retention — and shipped them open-source:

**Tweet 3 (Drop-in Cancel Flow + Real Stripe Offers)**
1/ Drop-in Cancel Modal (`/embed.js`)
One `<script>` tag on your billing page:
- Captures structured exit reasons + notes
- Routes each reason to a tailored offer (30% off 3mo Stripe coupon, 1-month pause, plan downgrade, or founder credit)
- Calls the real Stripe SDK (or runs persisted test-mode simulation locally)

**Tweet 4 (Idempotent Dunning Recovery)**
2/ Failed-Payment Dunning (`/api/webhooks/stripe`)
- Strict `stripe-signature` HMAC-SHA256 verification
- Event-ID idempotency (replayed Stripe webhooks NEVER double-send emails or double-count recovered revenue)
- Configurable Day 0 / Day 3 / Day 7 emails via Resend or SMTP
- Built-in Webhook Simulator + Local Email Outbox in the dashboard

**Tweet 5 (Zero-Config Tech Stack)**
3/ Built for indie hackers and real teams
- Next.js App Router + TypeScript + Tailwind
- Zero-config embedded SQLite (Node 22 built-in `node:sqlite`) — boots with `npm run dev`
- Production PostgreSQL schema + `docker-compose.yml` included
- Clean `ee/` Open-Core boundary for SSO, multi-workspace & A/B experiments

**Tweet 6 (CTA)**
Try the live interactive demo or clone and run `npm run dev` in under a minute:

Live demo: https://potstickers.jeezlabs.io
GitHub: https://github.com/jh1nresh/potstickers

Self-host free forever, or grab Cloud Pro for $29/mo flat (zero revenue tax).
Stars & PRs welcome — what retention offer saves the most customers for your SaaS?

---

## 2. Show HN Post

**Title:** Show HN: Potstickers – Open-source Churnkey alternative for Stripe cancel flows and dunning

**Body:**
Hi HN,

I built Potstickers (https://potstickers.jeezlabs.io · https://github.com/jh1nresh/potstickers) because commercial Stripe retention tools like Churnkey start at $250/mo and scale up with your MRR just to host a cancel survey, apply a Stripe coupon/pause, and send a 3-step failed-payment dunning sequence.

Potstickers is an open-source (AGPL-3.0) alternative built with Next.js, TypeScript, and Node 22's built-in `node:sqlite` (with a PostgreSQL production schema and Docker Compose setup):

- **Drop-in cancel widget (`/embed.js` + `/widget`)**: 3-step modal capturing exit reasons, routing to configurable offers (Stripe repeating coupon, `pause_collection`, plan downgrade, or founder feedback credit), and persisting outcomes.
- **HMAC-verified, idempotent dunning (`/api/webhooks/stripe`)**: Verifies `stripe-signature` HMACs with timestamp replay checks, deduplicates Stripe events by `event.id` plus a `(dunning_case_id, step_number)` unique constraint so webhook retries never double-email customers or double-count recovered revenue.
- **Zero-config local sandbox**: Boots immediately without Stripe or email keys — includes a live interactive cancel flow on the homepage, a persisted test-mode Stripe simulator, a Stripe Webhook Simulator in `/dashboard`, and a local email outbox preview.

Would love feedback on the webhook idempotency design, edge cases with Stripe subscription pauses/discounts, and what self-hosted founders want next (e.g., Paddle/LemonSqueezy adapters).

---

## 3. r/selfhosted Post

**Title:** I built Potstickers: an open-source, self-hostable alternative to Churnkey ($250/mo) for Stripe cancel flows & failed-payment dunning

**Body:**
If you run a SaaS or membership product on Stripe, tools like Churnkey charge $250+/month to show a cancel-reason modal, offer a retention discount/pause, and email customers when their card declines.

I built **Potstickers** so you can self-host the whole thing in 1 minute with Docker (`docker compose up -d`):

- **Zero external DB required** (uses Node 22 built-in SQLite on a mounted `/data` volume, with an optional `--profile postgres` setup included)
- **Drop-in `<script src="/embed.js">` cancel widget** with configurable reason → offer rules
- **Real Stripe integration** (applies coupons, `pause_collection`, or `cancel_at_period_end`, plus a local test-mode simulator if you want to try it without API keys)
- **Failed-payment dunning** with strict Stripe HMAC verification, webhook replay deduplication, and SMTP or Resend delivery (plus a local dev outbox preview)
- **AGPL-3.0 licensed** with a clean `ee/` boundary for enterprise-only features (SSO, multi-workspace, A/B experiments)

Live demo: https://potstickers.jeezlabs.io
Repo: https://github.com/jh1nresh/potstickers

Happy to answer questions about the Docker setup, SMTP configuration, or Stripe webhook handling!
