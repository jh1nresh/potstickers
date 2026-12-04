import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { POST as postRotateKeys } from "@/app/api/api-keys/rotate/route";
import { GET as getDashboard } from "@/app/api/dashboard/route";
import { PUT as putDunningRules } from "@/app/api/dunning/rules/route";
import { PUT as putRules } from "@/app/api/rules/route";
import { POST as postSimulate } from "@/app/api/webhooks/simulate/route";
import { GET as getWidgetConfig } from "@/app/api/widget/config/route";
import { POST as postWidgetSession } from "@/app/api/widget/session/route";
import { POST as completeWidgetSession } from "@/app/api/widget/session/[id]/complete/route";
import { SESSION_COOKIE_NAME, signSessionToken, verifySessionToken } from "@/lib/auth";
import {
  DEFAULT_PROJECT_ID,
  DEFAULT_PUBLIC_KEY,
  DEFAULT_SECRET_KEY,
  completeCancelSession,
  createCancelSession,
  getDashboardMetrics,
  getDb,
  hashSecret,
  listDunningCases,
  listEmailOutbox,
  resetDbForTests,
} from "@/lib/db";
import { detectDatabaseRuntime, resolveDbPath } from "@/lib/db-adapter";
import { advanceDunningCaseStep, processStripeWebhookEvent } from "@/lib/dunning";
import { sendDunningEmail } from "@/lib/mailer";
import {
  EXIT_REASON_CODES,
  calculateSaveRate,
  calculateSavedMrrCents,
  clampDiscountPercent,
  clampDurationMonths,
  clampPauseMonths,
  formatCurrencyCents,
  outcomeForOfferType,
} from "@/lib/retention";
import { createStripeSignatureHeader, verifyStripeWebhookSignature } from "@/lib/stripe";
import type { OfferType } from "@/lib/types";

/** Deterministic PRNG (Mulberry32) so property tests are 100% reproducible. */
function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("Property tests & implicit invariant proofs", () => {
  beforeEach(() => {
    resetDbForTests(":memory:", false);
  });

  it("Invariant 1 (1,000 trials): MRR conservation, overflow safety, clamping, and currency formatting", () => {
    const rng = makeRng(0x504f5453);
    const offerTypes: OfferType[] = ["discount", "pause", "downgrade", "feedback"];
    const currencies = ["usd", "USD", "eur", "GBP", "jpy", "", "INVALID", "123", "zz", "chf"];

    // Explicit overflow counterexample at Number.MAX_SAFE_INTEGER
    const maxSafeSaved = calculateSavedMrrCents({
      mrrCents: Number.MAX_SAFE_INTEGER,
      offerType: "discount",
      accepted: true,
      discountPercent: 30,
    });
    assert.ok(Number.isSafeInteger(maxSafeSaved));
    assert.ok(maxSafeSaved >= 0 && maxSafeSaved <= Number.MAX_SAFE_INTEGER);

    for (let i = 0; i < 1000; i++) {
      const mrr =
        i % 25 === 0
          ? Number.NaN
          : i % 25 === 1
            ? Number.POSITIVE_INFINITY
            : i % 25 === 2
              ? Number.MAX_SAFE_INTEGER
              : i % 10 === 3
                ? -Math.floor(rng() * 1_000_000)
                : Math.floor(rng() * 500_000_000);
      const pct = i % 20 === 0 ? Number.NaN : Math.floor((rng() - 0.3) * 300);
      const dg = i % 20 === 1 ? Number.NaN : Math.floor((rng() - 0.2) * 100_000);
      const offerType = offerTypes[i % offerTypes.length];
      const accepted = rng() > 0.3;

      const saved = calculateSavedMrrCents({ mrrCents: mrr, offerType, accepted, discountPercent: pct, downgradePriceCents: dg });
      const upper = Number.isFinite(mrr) ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.round(mrr))) : 0;

      assert.ok(Number.isSafeInteger(saved), `Non-safe integer saved MRR: ${saved}`);
      assert.ok(saved >= 0 && saved <= upper, `Conservation violated: ${saved} not in [0, ${upper}]`);
      if (!accepted) assert.equal(saved, 0);

      const cp = clampDiscountPercent(pct);
      assert.ok(Number.isInteger(cp) && cp >= 0 && cp <= 95);
      const cd = clampDurationMonths(pct);
      assert.ok(Number.isInteger(cd) && cd >= 1 && cd <= 24);
      const cpm = clampPauseMonths(pct);
      assert.ok(Number.isInteger(cpm) && cpm >= 1 && cpm <= 6);

      const rate = calculateSaveRate(Math.floor((rng() - 0.1) * 500), Math.floor((rng() - 0.1) * 500));
      assert.ok(Number.isFinite(rate) && rate >= 0 && rate <= 100);

      // Currency formatting must NEVER throw even on garbage currency codes from webhooks
      const formatted = formatCurrencyCents(mrr, currencies[i % currencies.length]);
      assert.ok(typeof formatted === "string" && formatted.length > 0);
    }
  });

  it("Invariant 2 (500 trials): Stripe HMAC signature verification & timestamp replay bounds", () => {
    const rng = makeRng(0x484d4143);
    const now = 1_760_000_000;

    for (let i = 0; i < 500; i++) {
      const secret = `whsec_prop_${Math.floor(rng() * 1e9)}`;
      const body = JSON.stringify({ id: `evt_${i}`, amount: Math.floor(rng() * 1_000_000), n: i });
      const drift = Math.floor((rng() - 0.5) * 1200); // [-600, +600]
      const ts = now + drift;
      const header = createStripeSignatureHeader(body, secret, ts);

      const res = verifyStripeWebhookSignature(body, header, secret, 300, now);
      if (Math.abs(drift) <= 300) {
        assert.equal(res.valid, true, `Valid sig rejected at drift=${drift}`);
      } else {
        assert.equal(res.valid, false, `Expired/future sig accepted at drift=${drift}`);
      }

      // Single-character payload tamper must ALWAYS fail
      const tampered = body.slice(0, -1) + "X";
      assert.equal(verifyStripeWebhookSignature(tampered, header, secret, 300, now).valid, false);

      // Wrong secret must ALWAYS fail
      assert.equal(verifyStripeWebhookSignature(body, header, `${secret}_other`, 300, now).valid, false);
    }
  });

  it("Invariant 3 (200 trials): Cancel session state machine monotonicity, SQL CHECK constraints & concurrent double-complete race", async () => {
    const db = getDb();

    // SQL CHECK constraints must reject invalid money or state directly at the DB layer
    const now = new Date().toISOString();
    assert.throws(() =>
      db.prepare(
        `INSERT INTO cancel_sessions VALUES ('bad_neg','proj_default','c','e@x.io','s','P',-100,'other','',NULL,'discount','started',0,'simulated','',?,NULL)`
      ).run(now)
    );
    assert.throws(() =>
      db.prepare(
        `INSERT INTO cancel_sessions VALUES ('bad_over','proj_default','c','e@x.io','s','P',1000,'other','',NULL,'discount','saved_discount',2000,'simulated','ref',?,?)`
      ).run(now, now)
    );
    assert.throws(() =>
      db.prepare(
        `INSERT INTO cancel_sessions VALUES ('bad_cancel_saved','proj_default','c','e@x.io','s','P',1000,'other','',NULL,'discount','canceled',500,'simulated','ref',?,?)`
      ).run(now, now)
    );

    const rng = makeRng(0x53544154);
    for (let i = 0; i < 200; i++) {
      const reason = EXIT_REASON_CODES[i % EXIT_REASON_CODES.length];
      const s = createCancelSession({
        project_id: DEFAULT_PROJECT_ID,
        customer_id: `cus_sm_${i}`,
        customer_email: `sm${i}@test.io`,
        subscription_id: `sub_sm_${i}`,
        plan_name: "Growth",
        mrr_cents: 19900,
        reason_code: reason,
        reason_note: "",
        offered_rule_id: null,
        offer_type: "discount",
      });

      const firstAccept = rng() > 0.5;
      const firstOutcome = outcomeForOfferType("discount", firstAccept);
      const firstSaved = firstAccept ? 13930 : 0;

      const c1 = completeCancelSession({
        id: s.id,
        outcome: firstOutcome,
        saved_mrr_cents: firstSaved,
        stripe_action_mode: "simulated",
        stripe_action_ref: `ref_1_${i}`,
      });
      assert.ok(c1 !== null && c1.outcome === firstOutcome && c1.saved_mrr_cents === firstSaved);

      // Opposite transition after completion must ALWAYS return null (monotonic & irreversible)
      const c2 = completeCancelSession({
        id: s.id,
        outcome: outcomeForOfferType("discount", !firstAccept),
        saved_mrr_cents: !firstAccept ? 13930 : 0,
        stripe_action_mode: "simulated",
        stripe_action_ref: `ref_2_${i}`,
      });
      assert.equal(c2, null);
    }

    // Concrete concurrent race counterexample against route handler
    const createRes = await postWidgetSession(
      new NextRequest("http://localhost:3101/api/widget/session", {
        method: "POST",
        headers: { "content-type": "application/json", "x-potstickers-key": DEFAULT_PUBLIC_KEY },
        body: JSON.stringify({
          customerId: "cus_race",
          customerEmail: "race@test.io",
          subscriptionId: "sub_race",
          planName: "Pro",
          mrrCents: 10000,
          reasonCode: "too_expensive",
        }),
      })
    );
    const { session } = await createRes.json();

    const mkReq = (accepted: boolean) =>
      completeWidgetSession(
        new NextRequest(`http://localhost:3101/api/widget/session/${session.id}/complete`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-potstickers-key": DEFAULT_PUBLIC_KEY },
          body: JSON.stringify({ accepted }),
        }),
        { params: Promise.resolve({ id: session.id }) }
      );

    const results = await Promise.all([mkReq(true), mkReq(false), mkReq(true)]);
    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [200, 409, 409], `Expected exactly one 200 and two 409s, got ${statuses}`);
  });

  it("Invariant 4 (200 trials): Webhook idempotency under arbitrary replay, out-of-order invoice.paid -> failed, concurrent mail race & O(1) rollup exactness", async () => {
    const rng = makeRng(0x57454248);

    // Counterexample CE-3a: invoice.paid arrives BEFORE delayed invoice.payment_failed
    const earlyPaid = await processStripeWebhookEvent(DEFAULT_PROJECT_ID, {
      id: "evt_ooo_paid_1",
      type: "invoice.paid",
      data: { object: { id: "in_ooo_1", customer: "cus_ooo_1", subscription: "sub_ooo_1", amount_paid: 19900 } },
    });
    assert.equal(earlyPaid.action, "invoice_paid_no_open_dunning_case");

    const lateFail = await processStripeWebhookEvent(DEFAULT_PROJECT_ID, {
      id: "evt_ooo_fail_1",
      type: "invoice.payment_failed",
      data: { object: { id: "in_ooo_1", customer: "cus_ooo_1", subscription: "sub_ooo_1", customer_email: "paid@test.io", amount_due: 19900 } },
    });
    assert.equal(lateFail.action, "late_failure_after_paid_ignored");
    assert.equal(lateFail.emailSent, false);
    assert.equal(listDunningCases(DEFAULT_PROJECT_ID).length, 0);
    assert.equal(listEmailOutbox(DEFAULT_PROJECT_ID).length, 0);

    // Counterexample CE-3c: subscription.deleted with empty customer/sub must NEVER close unrelated cases
    const openRes = await processStripeWebhookEvent(DEFAULT_PROJECT_ID, {
      id: "evt_open_guard",
      type: "invoice.payment_failed",
      data: { object: { id: "in_guard_1", customer: "cus_guard_1", subscription: "sub_guard_1", customer_email: "g@test.io", amount_due: 9900 } },
    });
    await processStripeWebhookEvent(DEFAULT_PROJECT_ID, {
      id: "evt_empty_del",
      type: "customer.subscription.deleted",
      data: { object: { id: "", customer: "" } },
    });
    assert.equal(listDunningCases(DEFAULT_PROJECT_ID).find((c) => c.id === openRes.dunningCaseId)?.status, "open");

    // Counterexample CE-3b: concurrent sendDunningEmail for same (case, step) sends strictly once
    const mailRace = await Promise.all(
      Array.from({ length: 5 }, (_, k) =>
        sendDunningEmail({
          projectId: DEFAULT_PROJECT_ID,
          dunningCaseId: openRes.dunningCaseId!,
          eventId: `evt_race_${k}`,
          toEmail: "g@test.io",
          stepNumber: 2,
          subject: "Step 2",
          body: "Update card",
        })
      )
    );
    assert.equal(mailRace.filter((r) => r.sent).length, 1);
    assert.equal(mailRace.filter((r) => r.duplicate).length, 4);

    // 200 randomized webhook/dunning/session operations + brute-force rollup exactness check
    for (let i = 0; i < 200; i++) {
      const inv = `in_prop_${i % 40}`;
      const r = rng();
      if (r < 0.4) {
        const evt = {
          id: `evt_p_fail_${i % 60}`, // intentional duplicate event IDs
          type: "invoice.payment_failed",
          data: { object: { id: inv, customer: `cus_p_${i % 40}`, subscription: `sub_p_${i % 40}`, customer_email: `u${i % 40}@p.io`, amount_due: 5000 + (i % 5) * 1000 } },
        };
        await processStripeWebhookEvent(DEFAULT_PROJECT_ID, evt);
        const dup = await processStripeWebhookEvent(DEFAULT_PROJECT_ID, evt);
        assert.equal(dup.duplicate, true);
      } else if (r < 0.7) {
        await processStripeWebhookEvent(DEFAULT_PROJECT_ID, {
          id: `evt_p_paid_${i}`,
          type: "invoice.paid",
          data: { object: { id: inv, customer: `cus_p_${i % 40}`, amount_paid: 5000 + (i % 5) * 1000 } },
        });
      } else if (r < 0.85) {
        const open = listDunningCases(DEFAULT_PROJECT_ID, 200).find((c) => c.status === "open" && c.current_step < 3);
        if (open) await advanceDunningCaseStep(DEFAULT_PROJECT_ID, open.id);
      } else {
        await processStripeWebhookEvent(DEFAULT_PROJECT_ID, {
          id: `evt_p_del_${i}`,
          type: "customer.subscription.deleted",
          data: { object: { id: `sub_p_${i % 40}`, customer: `cus_p_${i % 40}` } },
        });
      }
    }

    // Prove O(1) trigger-maintained rollup matches brute-force SQL 100%
    const db = getDb();
    const rollup = getDashboardMetrics(DEFAULT_PROJECT_ID);
    const bruteDunning = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN status = 'recovered' THEN amount_cents ELSE 0 END), 0) AS rc,
           COALESCE(SUM(CASE WHEN status = 'recovered' THEN 1 ELSE 0 END), 0) AS rcnt,
           COALESCE(SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END), 0) AS ocnt,
           COALESCE(SUM(CASE WHEN status = 'open' THEN amount_cents ELSE 0 END), 0) AS arc
         FROM dunning_cases WHERE project_id = ?`
      )
      .get(DEFAULT_PROJECT_ID) as { rc: number; rcnt: number; ocnt: number; arc: number };
    const bruteEmails = (db.prepare("SELECT COUNT(*) AS c FROM email_outbox WHERE project_id = ?").get(DEFAULT_PROJECT_ID) as { c: number }).c;

    assert.equal(rollup.recoveredDunningCents, bruteDunning.rc);
    assert.equal(rollup.recoveredDunningCount, bruteDunning.rcnt);
    assert.equal(rollup.openDunningCount, bruteDunning.ocnt);
    assert.equal(rollup.atRiskDunningCents, bruteDunning.arc);
    assert.equal(rollup.emailsSentCount, bruteEmails);
  });

  it("Invariant 5 (300 trials): Auth token/key boundaries & strict multi-project tenant isolation", async () => {
    const now = Math.floor(Date.now() / 1000);

    // 200 randomized malformed/expired/future session cookies fail closed
    for (let i = 0; i < 100; i++) {
      assert.equal(verifySessionToken(signSessionToken("proj_default", now - 60 * 60 * 24 * 8 - i), 60 * 60 * 24 * 7, now).valid, false);
      assert.equal(verifySessionToken(signSessionToken("proj_default", now + 120 + i), 60 * 60 * 24 * 7, now).valid, false);
      assert.equal(verifySessionToken(`proj_default.1e9.${"a".repeat(64)}`, 60 * 60 * 24 * 7, now).valid, false);
    }

    // Publishable key MUST NEVER authenticate any admin endpoint
    const adminEndpoints = [
      () => getDashboard(new NextRequest("http://localhost:3101/api/dashboard", { headers: { authorization: `Bearer ${DEFAULT_PUBLIC_KEY}` } })),
      () => putRules(new NextRequest("http://localhost:3101/api/rules", { method: "PUT", headers: { authorization: `Bearer ${DEFAULT_PUBLIC_KEY}`, "content-type": "application/json" }, body: "{}" })),
      () => putDunningRules(new NextRequest("http://localhost:3101/api/dunning/rules", { method: "PUT", headers: { "x-api-key": DEFAULT_PUBLIC_KEY, "content-type": "application/json" }, body: "{}" })),
      () => postRotateKeys(new NextRequest("http://localhost:3101/api/api-keys/rotate", { method: "POST", headers: { authorization: `Bearer ${DEFAULT_PUBLIC_KEY}` } })),
      () => postSimulate(new NextRequest("http://localhost:3101/api/webhooks/simulate", { method: "POST", headers: { authorization: `Bearer ${DEFAULT_PUBLIC_KEY}`, "content-type": "application/json" }, body: "{}" })),
    ];
    for (const call of adminEndpoints) {
      assert.equal((await call()).status, 401);
    }

    // Secret key MUST NEVER authenticate public widget endpoint
    const skOnWidget = await getWidgetConfig(new NextRequest(`http://localhost:3101/api/widget/config?key=${DEFAULT_SECRET_KEY}`));
    assert.equal(skOnWidget.status, 401);

    // Multi-project tenant isolation: create Tenant B
    const db = getDb();
    const tenantBSecret = "sk_live_tenant_b_secret_0001";
    const tenantBPub = "pk_live_tenant_b_pub_0001";
    db.prepare(
      `INSERT INTO projects (id, name, api_key_hash, api_key_prefix, public_key, webhook_secret, brand_color, created_at)
       VALUES ('proj_tenant_b', 'Beta Corp', ?, 'sk_live_tenant...', ?, 'whsec_b', '#171717', ?)`
    ).run(hashSecret(tenantBSecret), tenantBPub, new Date().toISOString());

    // Tenant A creates a cancel session
    const sessARes = await postWidgetSession(
      new NextRequest("http://localhost:3101/api/widget/session", {
        method: "POST",
        headers: { "content-type": "application/json", "x-potstickers-key": DEFAULT_PUBLIC_KEY },
        body: JSON.stringify({ customerId: "cus_a", customerEmail: "a@alpha.io", subscriptionId: "sub_a", planName: "Pro", mrrCents: 19900, reasonCode: "too_expensive" }),
      })
    );
    const { session: sessA } = await sessARes.json();

    // Tenant B MUST NOT be able to complete Tenant A's session (404)
    const crossComplete = await completeWidgetSession(
      new NextRequest(`http://localhost:3101/api/widget/session/${sessA.id}/complete`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-potstickers-key": tenantBPub },
        body: JSON.stringify({ accepted: true }),
      }),
      { params: Promise.resolve({ id: sessA.id }) }
    );
    assert.equal(crossComplete.status, 404);

    // Tenant B admin Bearer key authenticates as Tenant B, seeing 0 sessions from Tenant A
    const dashB = await getDashboard(
      new NextRequest("http://localhost:3101/api/dashboard", { headers: { authorization: `Bearer ${tenantBSecret}` } })
    );
    assert.equal(dashB.status, 200);
    const dashBJson = await dashB.json();
    assert.equal(dashBJson.project.id, "proj_tenant_b");
    assert.equal(dashBJson.sessions.length, 0);

    // Valid Tenant B session cookie authenticates as Tenant B
    const cookieB = signSessionToken("proj_tenant_b");
    const dashBCookie = await getDashboard(
      new NextRequest("http://localhost:3101/api/dashboard", { headers: { cookie: `${SESSION_COOKIE_NAME}=${cookieB}` } })
    );
    assert.equal(dashBCookie.status, 200);
    assert.equal((await dashBCookie.json()).project.id, "proj_tenant_b");

    // Key rotation immediately invalidates old secret & publishable keys
    const rotRes = await postRotateKeys(
      new NextRequest("http://localhost:3101/api/api-keys/rotate", { method: "POST", headers: { authorization: `Bearer ${tenantBSecret}` } })
    );
    assert.equal(rotRes.status, 200);
    const { secretKey: newSecretB, publicKey: newPubB } = await rotRes.json();

    assert.equal(
      (await getDashboard(new NextRequest("http://localhost:3101/api/dashboard", { headers: { authorization: `Bearer ${tenantBSecret}` } }))).status,
      401
    );
    assert.equal(
      (await getDashboard(new NextRequest("http://localhost:3101/api/dashboard", { headers: { authorization: `Bearer ${newSecretB}` } }))).status,
      200
    );
    assert.equal((await getWidgetConfig(new NextRequest(`http://localhost:3101/api/widget/config?key=${tenantBPub}`))).status, 401);
    assert.equal((await getWidgetConfig(new NextRequest(`http://localhost:3101/api/widget/config?key=${newPubB}`))).status, 200);
  });

  it("Invariant 6 (Vercel /tmp safety matrix): never resolves relative path under VERCEL=1", () => {
    const origV = process.env.VERCEL;
    const origP = process.env.DATABASE_PATH;
    const origU = process.env.DATABASE_URL;
    try {
      delete process.env.DATABASE_URL;
      for (const dbPath of [undefined, "", "   "]) {
        process.env.VERCEL = "1";
        if (dbPath === undefined) delete process.env.DATABASE_PATH;
        else process.env.DATABASE_PATH = dbPath;
        assert.equal(resolveDbPath(), "/tmp/potstickers/potstickers.db");
        assert.equal(detectDatabaseRuntime().configuredPathOrUrl, "/tmp/potstickers/potstickers.db");
      }
      process.env.DATABASE_PATH = ":memory:";
      assert.equal(resolveDbPath(), ":memory:");
    } finally {
      if (origV === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = origV;
      if (origP === undefined) delete process.env.DATABASE_PATH;
      else process.env.DATABASE_PATH = origP;
      if (origU === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = origU;
    }
  });
});
