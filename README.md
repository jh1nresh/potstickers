# Potstickers

**The open-source Churnkey alternative.** Drop-in Stripe cancel flows, rule-based retention offers, and HMAC-verified idempotent failed-payment dunning — without paying **$250+/month** or a revenue-share tax on the MRR you save.

> Self-host free forever under **GNU AGPL-3.0**, or run **Potstickers Cloud Pro** for **$29/mo flat**.
>
> **Live Demo:** https://potstickers.jeezlabs.io · **Founder Dashboard:** https://potstickers.jeezlabs.io/dashboard · **Standalone Widget:** https://potstickers.jeezlabs.io/widget

![Potstickers Landing & Live Cancel Flow](./docs/landing-unslop.png)

![Potstickers Founder Dashboard](./docs/dashboard-unslop.png)

---

## Why Potstickers?

Every SaaS with Stripe subscriptions leaks 20–40% of preventable churn from two places:

1. **Voluntary churn**: Users click "Cancel" and leave immediately with zero exit feedback and zero pause/discount/downgrade save offers.
2. **Involuntary churn**: Cards expire or decline (`invoice.payment_failed`), and nobody follows up cleanly before Stripe cancels the subscription.

Commercial retention tools like **Churnkey** charge **$250–$850+/mo** (plus MRR-based tiers) to solve this. **Potstickers** gives you the full stack in one lean, self-hostable Next.js + Node 22 + SQLite/PostgreSQL codebase you can boot in 60 seconds.

---

## Features

- **1-Line Drop-In Cancel Flow Widget (`/widget` & `/embed.js`)**
  - Clean 3-step modal: Exit survey (6 structured reasons + optional note) → Dynamic rule-based offer → Real Stripe coupon/pause/downgrade/cancel execution.
  - Real Stripe SDK calls when `STRIPE_SECRET_KEY` is configured; full persisted test-mode simulation out of the box when unconfigured.
- **Dynamic Retention Offer Engine (`/dashboard?tab=rules`)**
  - Map every exit reason (`too_expensive`, `temporary_pause`, `missing_features`, `switching_competitor`, `technical_issues`, `other`) to repeating Stripe coupons, billing pauses, plan downgrades, or founder credits.
  - Deterministic, strictly bounded MRR preservation math.
- **Failed-Payment Dunning Recovery (`/api/webhooks/stripe`)**
  - Real Stripe `stripe-signature` HMAC-SHA256 verification with replay window enforcement.
  - Strict idempotency keyed by Stripe `event.id` + `(dunning_case_id, step_number)` — replayed webhooks never double-send emails or double-count recovered MRR.
  - Configurable 3-step Day 0 / Day 3 / Day 7 email sequence with Resend API, zero-dependency SMTP, and a built-in Local Outbox Preview + Stripe Webhook Simulator.
- **Founder Dashboard (`/dashboard`)**
  - Live Saved MRR, Save Rate %, Recovered Failed Payments, Cancel Reasons Breakdown chart, Recent Sessions & Dunning Queue, Flow Rules Editor, and API Key rotation.

---

## 1-Command Quickstart

### Local (Node 22, zero external dependencies — uses built-in `node:sqlite`)

```bash
git clone https://github.com/jh1nresh/potstickers.git
cd potstickers
npm install && npm run dev
```

Open **http://localhost:3101** for the landing page + live interactive cancel flow, or **http://localhost:3101/dashboard** for the Founder Dashboard.

### Docker (1-Minute Self-Host)

```bash
cp .env.example .env
docker compose up -d --build
```

For PostgreSQL readiness, boot the optional Postgres profile (auto-initializes `db/postgres-schema.sql`):

```bash
docker compose --profile postgres up -d
```

---

## Drop-In Embed Example

Add one script tag to your billing settings page:

```html
<script src="https://your-potstickers-host.com/embed.js" async></script>
<button
  onclick="Potstickers.openCancelFlow({
    apiKey: 'pk_live_potstickers_demo_01',
    customerId: 'cus_123',
    customerEmail: 'founder@acme.io',
    subscriptionId: 'sub_123',
    planName: 'Growth Plan',
    mrrCents: 19900,
    onComplete: (res) => console.log('Retention outcome:', res)
  })"
>
  Cancel Subscription
</button>
```

---

## Architecture

- `src/app/` — Next.js App Router pages (`/`, `/widget`, `/dashboard`), `/embed.js` loader, and API routes under `src/app/api/`
- `src/components/` — Interactive cancel flow widget, founder dashboard, MRR chart, and savings calculator
- `src/lib/` — SQLite/Postgres data layer with O(1) trigger rollups, retention math, Stripe SDK & HMAC verification, idempotent dunning, and auth
- `db/` — Production PostgreSQL schema mirror (`db/postgres-schema.sql`)
- `ee/` — Enterprise Open-Core boundary (SSO, multi-workspace, A/B experiments) gated behind `POTSTICKERS_EE_LICENSE_KEY`
- `tests/` — Unit, API boundary, randomized property, and executable repo-invariant test suites

---

## Environment Variables

Copy `.env.example` to `.env.local`. Everything works with zero env vars in local dev mode.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | No | `http://localhost:3101` | Public URL used in `/embed.js` and dunning payment links |
| `DATABASE_PATH` | No | `./data/potstickers.db` | SQLite database file path |
| `DATABASE_URL` | No | — | PostgreSQL connection string (`db/postgres-schema.sql`) |
| `POTSTICKERS_SESSION_SECRET` | Prod | dev fallback | Secret used to HMAC-sign dashboard session cookies |
| `POTSTICKERS_ADMIN_TOKEN` | Prod | — | Optional token/password protecting `/dashboard` & admin APIs |
| `STRIPE_SECRET_KEY` | Live | test simulation | Stripe secret key for applying real coupons, pauses & cancels |
| `STRIPE_WEBHOOK_SECRET` | Live | local dev secret | Stripe `whsec_...` signing secret for `/api/webhooks/stripe` |
| `RESEND_API_KEY` | Optional | local outbox | Resend API key for sending dunning recovery emails |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | Optional | local outbox | Zero-dep SMTP transport for self-hosted mail delivery |
| `POTSTICKERS_EE_LICENSE_KEY` | Optional | Community AGPL | Commercial Enterprise key unlocking `ee/` modules |

---

## Open Source vs Cloud Pro vs Churnkey

| Feature | Churnkey ($250–$850+/mo) | Potstickers Self-Hosted ($0) | Potstickers Cloud Pro ($29/mo) |
| --- | --- | --- | --- |
| Drop-in Stripe cancel flow | Yes | Yes | Yes |
| Rule-based coupons, pauses & downgrades | Yes | Yes | Yes |
| Failed-payment dunning (Day 0/3/7) | Yes | Yes | Yes |
| Revenue-share tax | Yes (scales with MRR) | **0%** | **0%** |
| Full source code & DB ownership | No | **AGPL-3.0** | Open Core |
| Managed CDN + Resend deliverability | Yes | Bring your own | **Included** |
| SSO, Multi-Workspace, A/B (`ee/`) | Enterprise | Enterprise License | Enterprise ($199/mo) |

---

## Testing & Verification

```bash
npm run typecheck   # tsc --noEmit
npm test            # unit, invariant, HMAC, idempotency & auth boundary tests
npm run build       # production Next.js standalone build
```

---

## License

Core software is licensed under **GNU AGPL-3.0** (see [`LICENSE`](./LICENSE)). Enterprise modules in `ee/` are governed by the Potstickers Commercial Enterprise License (see [`ee/README.md`](./ee/README.md)).
