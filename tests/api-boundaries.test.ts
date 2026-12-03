import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { GET as getDashboard } from "@/app/api/dashboard/route";
import { PUT as putRule } from "@/app/api/rules/route";
import { POST as postStripeWebhook } from "@/app/api/webhooks/stripe/route";
import { GET as getWidgetConfig } from "@/app/api/widget/config/route";
import { POST as postWidgetSession } from "@/app/api/widget/session/route";
import { POST as completeWidgetSession } from "@/app/api/widget/session/[id]/complete/route";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth";
import {
  DEFAULT_PROJECT_ID,
  DEFAULT_PUBLIC_KEY,
  DEFAULT_SECRET_KEY,
  DEFAULT_WEBHOOK_SECRET,
  resetDbForTests,
} from "@/lib/db";
import { createStripeSignatureHeader } from "@/lib/stripe";

describe("API authentication boundaries & end-to-end route handlers", () => {
  beforeEach(() => {
    resetDbForTests(":memory:", false);
  });

  it("rejects unauthenticated and invalid-credential requests to admin endpoints with 401", async () => {
    // Missing auth
    const noAuthReq = new NextRequest("http://localhost:3101/api/dashboard");
    const noAuthRes = await getDashboard(noAuthReq);
    assert.equal(noAuthRes.status, 401);

    // Wrong Bearer key
    const badBearerReq = new NextRequest("http://localhost:3101/api/dashboard", {
      headers: { authorization: "Bearer sk_wrong_key" },
    });
    const badBearerRes = await getDashboard(badBearerReq);
    assert.equal(badBearerRes.status, 401);

    // Tampered session cookie
    const badCookieReq = new NextRequest("http://localhost:3101/api/dashboard", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=proj_default.1999999999.deadbeef` },
    });
    const badCookieRes = await getDashboard(badCookieReq);
    assert.equal(badCookieRes.status, 401);

    // Unauthenticated PUT /api/rules must fail with 401
    const unauthPut = new NextRequest("http://localhost:3101/api/rules", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        reason_code: "too_expensive",
        offer_type: "discount",
        headline: "Injected",
        description: "Should fail",
        cta_label: "No",
      }),
    });
    assert.equal((await putRule(unauthPut)).status, 401);
  });

  it("allows valid Bearer secret key or valid signed session cookie and never exposes api_key_hash", async () => {
    const bearerReq = new NextRequest("http://localhost:3101/api/dashboard", {
      headers: { authorization: `Bearer ${DEFAULT_SECRET_KEY}` },
    });
    const bearerRes = await getDashboard(bearerReq);
    assert.equal(bearerRes.status, 200);
    const body = await bearerRes.json();
    assert.equal(body.project.id, DEFAULT_PROJECT_ID);
    assert.equal("api_key_hash" in body.project, false);

    const cookieVal = signSessionToken(DEFAULT_PROJECT_ID);
    const cookieReq = new NextRequest("http://localhost:3101/api/dashboard", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${cookieVal}` },
    });
    assert.equal((await getDashboard(cookieReq)).status, 200);
  });

  it("enforces publishable key auth on widget routes and runs full save flow with double-complete guard", async () => {
    // Missing or wrong key -> 401
    const badCfg = await getWidgetConfig(
      new NextRequest("http://localhost:3101/api/widget/config?key=pk_fake")
    );
    assert.equal(badCfg.status, 401);

    // Valid key -> 200
    const goodCfg = await getWidgetConfig(
      new NextRequest(`http://localhost:3101/api/widget/config?key=${DEFAULT_PUBLIC_KEY}`)
    );
    assert.equal(goodCfg.status, 200);

    // Start cancel session
    const createReq = new NextRequest("http://localhost:3101/api/widget/session", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-potstickers-key": DEFAULT_PUBLIC_KEY,
      },
      body: JSON.stringify({
        customerId: "cus_e2e_1",
        customerEmail: "maya@e2e.test",
        subscriptionId: "sub_e2e_1",
        planName: "Growth Plan",
        mrrCents: 20000,
        reasonCode: "too_expensive",
        reasonNote: "Tight quarter",
      }),
    });
    const createRes = await postWidgetSession(createReq);
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.offer.offer_type, "discount");

    // Accept retention offer
    const completeReq = new NextRequest(
      `http://localhost:3101/api/widget/session/${created.session.id}/complete`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-potstickers-key": DEFAULT_PUBLIC_KEY,
        },
        body: JSON.stringify({ accepted: true }),
      }
    );
    const completeRes = await completeWidgetSession(completeReq, {
      params: Promise.resolve({ id: created.session.id }),
    });
    assert.equal(completeRes.status, 200);
    const completed = await completeRes.json();
    assert.equal(completed.session.outcome, "saved_discount");
    // 30% off $200.00 = $140.00 retained
    assert.equal(completed.session.saved_mrr_cents, 14000);

    // Completing same session a second time must return 409 Conflict
    const repeatRes = await completeWidgetSession(
      new NextRequest(
        `http://localhost:3101/api/widget/session/${created.session.id}/complete`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-potstickers-key": DEFAULT_PUBLIC_KEY,
          },
          body: JSON.stringify({ accepted: true }),
        }
      ),
      { params: Promise.resolve({ id: created.session.id }) }
    );
    assert.equal(repeatRes.status, 409);

    // Dashboard reflects exact persisted saved MRR
    const dashRes = await getDashboard(
      new NextRequest("http://localhost:3101/api/dashboard", {
        headers: { authorization: `Bearer ${DEFAULT_SECRET_KEY}` },
      })
    );
    const dash = await dashRes.json();
    assert.equal(dash.metrics.savedMrrCents, 14000);
    assert.equal(dash.metrics.saveRatePercent, 100);
  });

  it("rejects tampered webhook signature with 400 and deduplicates valid signed replays", async () => {
    const payload = JSON.stringify({
      id: "evt_route_test_1",
      type: "invoice.payment_failed",
      data: {
        object: {
          id: "in_route_1",
          customer: "cus_route_1",
          subscription: "sub_route_1",
          customer_email: "route@test.io",
          amount_due: 12900,
          currency: "usd",
        },
      },
    });

    // Tampered signature -> 400
    const badRes = await postStripeWebhook(
      new NextRequest("http://localhost:3101/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "t=1700000000,v1=" + "0".repeat(64) },
        body: payload,
      })
    );
    assert.equal(badRes.status, 400);

    // Valid signature -> 200 processed
    const validSig = createStripeSignatureHeader(payload, DEFAULT_WEBHOOK_SECRET);
    const okRes = await postStripeWebhook(
      new NextRequest("http://localhost:3101/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": validSig },
        body: payload,
      })
    );
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.equal(okJson.duplicate, false);
    assert.equal(okJson.emailSent, true);

    // Exact replay -> 200 duplicate_ignored
    const replayRes = await postStripeWebhook(
      new NextRequest("http://localhost:3101/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": validSig },
        body: payload,
      })
    );
    assert.equal(replayRes.status, 200);
    const replayJson = await replayRes.json();
    assert.equal(replayJson.duplicate, true);
  });
});
