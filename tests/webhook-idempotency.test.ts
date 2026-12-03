import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  DEFAULT_PROJECT_ID,
  getDashboardMetrics,
  listDunningCases,
  listEmailOutbox,
  resetDbForTests,
} from "@/lib/db";
import {
  advanceDunningCaseStep,
  processStripeWebhookEvent,
} from "@/lib/dunning";
import {
  createStripeSignatureHeader,
  verifyStripeWebhookSignature,
} from "@/lib/stripe";

describe("Stripe webhook HMAC verification", () => {
  const secret = "whsec_test_secret_1234567890";
  const body = JSON.stringify({
    id: "evt_hmac_1",
    type: "invoice.payment_failed",
    data: { object: { id: "in_1" } },
  });

  it("accepts a valid HMAC-SHA256 signature within tolerance", () => {
    const now = 1_750_000_000;
    const header = createStripeSignatureHeader(body, secret, now);
    const res = verifyStripeWebhookSignature(body, header, secret, 300, now + 10);
    assert.equal(res.valid, true);
  });

  it("rejects tampered payload body", () => {
    const now = 1_750_000_000;
    const header = createStripeSignatureHeader(body, secret, now);
    const tampered = body.replace("in_1", "in_999");
    const res = verifyStripeWebhookSignature(tampered, header, secret, 300, now + 5);
    assert.equal(res.valid, false);
  });

  it("rejects wrong webhook secret, missing header, and expired timestamps", () => {
    const now = 1_750_000_000;
    const header = createStripeSignatureHeader(body, secret, now);

    assert.equal(
      verifyStripeWebhookSignature(body, header, "whsec_wrong_secret", 300, now).valid,
      false
    );
    assert.equal(verifyStripeWebhookSignature(body, null, secret, 300, now).valid, false);
    assert.equal(
      verifyStripeWebhookSignature(body, "t=notanumber,v1=deadbeef", secret, 300, now).valid,
      false
    );
    // Replay older than 5-minute tolerance window
    assert.equal(
      verifyStripeWebhookSignature(body, header, secret, 300, now + 601).valid,
      false
    );
  });
});

describe("Webhook idempotency & dunning recovery invariants", () => {
  beforeEach(() => {
    resetDbForTests(":memory:", false);
  });

  it("replaying the exact same invoice.payment_failed event ID is strictly a no-op", async () => {
    const failedEvent = {
      id: "evt_idem_fail_001",
      type: "invoice.payment_failed",
      data: {
        object: {
          id: "in_idem_001",
          customer: "cus_idem_001",
          subscription: "sub_idem_001",
          customer_email: "billing@acme.test",
          amount_due: 19900,
          currency: "usd",
        },
      },
    };

    const first = await processStripeWebhookEvent(DEFAULT_PROJECT_ID, failedEvent);
    assert.equal(first.duplicate, false);
    assert.equal(first.processed, true);
    assert.equal(first.emailSent, true);

    // Replay the exact same event 5 times
    for (let i = 0; i < 5; i++) {
      const replay = await processStripeWebhookEvent(DEFAULT_PROJECT_ID, failedEvent);
      assert.equal(replay.duplicate, true);
      assert.equal(replay.processed, false);
      assert.equal(replay.action, "duplicate_ignored");
    }

    assert.equal(listDunningCases(DEFAULT_PROJECT_ID).length, 1);
    assert.equal(listEmailOutbox(DEFAULT_PROJECT_ID).length, 1);
  });

  it("never double-sends Step 1 email even if a second distinct event arrives for the same invoice", async () => {
    const baseObj = {
      id: "in_same_002",
      customer: "cus_same_002",
      subscription: "sub_same_002",
      customer_email: "ops@acme.test",
      amount_due: 9900,
      currency: "usd",
    };

    const r1 = await processStripeWebhookEvent(DEFAULT_PROJECT_ID, {
      id: "evt_distinct_a",
      type: "invoice.payment_failed",
      data: { object: baseObj },
    });
    const r2 = await processStripeWebhookEvent(DEFAULT_PROJECT_ID, {
      id: "evt_distinct_b",
      type: "invoice.payment_failed",
      data: { object: baseObj },
    });

    assert.equal(r1.emailSent, true);
    assert.equal(r2.emailSent, false);
    assert.equal(listEmailOutbox(DEFAULT_PROJECT_ID).length, 1);
  });

  it("advances Day 3 & Day 7 steps and recovers revenue strictly once on invoice.paid", async () => {
    const failed = await processStripeWebhookEvent(DEFAULT_PROJECT_ID, {
      id: "evt_rec_fail",
      type: "invoice.payment_failed",
      data: {
        object: {
          id: "in_rec_99",
          customer: "cus_rec_99",
          subscription: "sub_rec_99",
          customer_email: "ceo@startup.io",
          amount_due: 29900,
          currency: "usd",
        },
      },
    });
    assert.ok(failed.dunningCaseId);

    // Advance to Step 2 and Step 3
    const step2 = await advanceDunningCaseStep(DEFAULT_PROJECT_ID, failed.dunningCaseId!);
    assert.equal(step2.ok, true);
    assert.equal(step2.stepSent, 2);

    const step3 = await advanceDunningCaseStep(DEFAULT_PROJECT_ID, failed.dunningCaseId!);
    assert.equal(step3.ok, true);
    assert.equal(step3.stepSent, 3);

    // Step 4 must be rejected cleanly
    const step4 = await advanceDunningCaseStep(DEFAULT_PROJECT_ID, failed.dunningCaseId!);
    assert.equal(step4.ok, false);
    assert.equal(listEmailOutbox(DEFAULT_PROJECT_ID).length, 3);

    // Recover payment
    const paid1 = await processStripeWebhookEvent(DEFAULT_PROJECT_ID, {
      id: "evt_rec_paid_1",
      type: "invoice.paid",
      data: {
        object: {
          id: "in_rec_99",
          customer: "cus_rec_99",
          subscription: "sub_rec_99",
          amount_paid: 29900,
          currency: "usd",
        },
      },
    });
    assert.equal(paid1.action, "dunning_recovered");
    assert.equal(paid1.recoveredAmountCents, 29900);

    // Replay same invoice.paid AND a distinct duplicate invoice.paid — must NEVER double-count!
    const paidReplay = await processStripeWebhookEvent(DEFAULT_PROJECT_ID, {
      id: "evt_rec_paid_1",
      type: "invoice.paid",
      data: { object: { id: "in_rec_99", amount_paid: 29900 } },
    });
    assert.equal(paidReplay.duplicate, true);

    const paidDistinct = await processStripeWebhookEvent(DEFAULT_PROJECT_ID, {
      id: "evt_rec_paid_2",
      type: "invoice.paid",
      data: { object: { id: "in_rec_99", amount_paid: 29900 } },
    });
    assert.equal(paidDistinct.recoveredAmountCents, 0);

    const metrics = getDashboardMetrics(DEFAULT_PROJECT_ID);
    assert.equal(metrics.recoveredDunningCents, 29900);
    assert.equal(metrics.recoveredDunningCount, 1);
  });

  it("closes open dunning cases when customer.subscription.deleted fires", async () => {
    await processStripeWebhookEvent(DEFAULT_PROJECT_ID, {
      id: "evt_del_fail",
      type: "invoice.payment_failed",
      data: {
        object: {
          id: "in_del_1",
          customer: "cus_del_1",
          subscription: "sub_del_1",
          customer_email: "bye@startup.io",
          amount_due: 4900,
        },
      },
    });

    const deleted = await processStripeWebhookEvent(DEFAULT_PROJECT_ID, {
      id: "evt_sub_deleted",
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: "sub_del_1",
          customer: "cus_del_1",
        },
      },
    });
    assert.equal(deleted.action, "dunning_cases_closed_as_canceled");
    const cases = listDunningCases(DEFAULT_PROJECT_ID);
    assert.equal(cases[0].status, "canceled");
  });
});
