# Potstickers Enterprise (`ee/`)

This directory contains Potstickers Enterprise Edition boundaries designed for clean **Open-Core** separation from day 1:

- `license.ts` — Runtime license validation (`POTSTICKERS_EE_LICENSE_KEY`) and feature gating.
- `sso.ts` — SAML 2.0 / OIDC Single Sign-On configuration boundary.
- `workspaces.ts` — Multi-workspace & multi-Stripe-account tenancy boundary.
- `experiments.ts` — Deterministic A/B retention offer split-testing engine.

All core cancel flows, retention offer rules, Stripe coupon/pause integrations, webhook HMAC verification, idempotent dunning sequences, and the founder dashboard live in `src/` under **GNU AGPL-3.0**.

To license Enterprise features for self-hosted deployments or upgrade to Potstickers Cloud Pro ($29/mo flat, zero revenue tax), contact `enterprise@potstickers.dev`.
