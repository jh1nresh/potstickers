import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  EXIT_REASON_CODES,
  calculateSaveRate,
  calculateSavedMrrCents,
  clampDiscountPercent,
  selectOfferRule,
} from "@/lib/retention";
import type { OfferRule, OfferType } from "@/lib/types";
import { assignExperimentVariant } from "@ee/experiments";
import { getEnterpriseLicenseStatus } from "@ee/license";
import { configureSamlSso } from "@ee/sso";

describe("Retention math invariants & property checks", () => {
  it("keeps saved MRR strictly bounded within [0, mrrCents] across all combinations", () => {
    const mrrValues = [-500, 0, 1, 99, 1900, 4900, 9900, 19900, 29900, 1_000_000, Number.NaN];
    const discounts = [-20, 0, 1, 15, 30, 50, 95, 100, 250, Number.NaN];
    const downgrades = [-100, 0, 900, 1900, 9900, 999_999];
    const offerTypes: OfferType[] = ["discount", "pause", "downgrade", "feedback"];

    for (const mrr of mrrValues) {
      const safeUpper = Number.isFinite(mrr) ? Math.max(0, Math.round(mrr)) : 0;
      for (const offerType of offerTypes) {
        // Declining an offer must ALWAYS save 0 MRR
        const declined = calculateSavedMrrCents({
          mrrCents: mrr,
          offerType,
          accepted: false,
          discountPercent: 30,
          downgradePriceCents: 1900,
        });
        assert.equal(declined, 0);

        for (const pct of discounts) {
          for (const dg of downgrades) {
            const saved = calculateSavedMrrCents({
              mrrCents: mrr,
              offerType,
              accepted: true,
              discountPercent: pct,
              downgradePriceCents: dg,
            });
            assert.ok(Number.isInteger(saved), `Expected integer saved MRR, got ${saved}`);
            assert.ok(saved >= 0, `Saved MRR must never be negative: ${saved}`);
            assert.ok(
              saved <= safeUpper,
              `Saved MRR (${saved}) must never exceed original MRR (${safeUpper})`
            );
          }
        }
      }
    }
  });

  it("computes exact discount retention amounts", () => {
    // 30% off $199.00 = $139.30 retained
    assert.equal(
      calculateSavedMrrCents({
        mrrCents: 19900,
        offerType: "discount",
        accepted: true,
        discountPercent: 30,
      }),
      13930
    );
    // Pause preserves full MRR
    assert.equal(
      calculateSavedMrrCents({
        mrrCents: 9900,
        offerType: "pause",
        accepted: true,
      }),
      9900
    );
    // Downgrade caps at original MRR
    assert.equal(
      calculateSavedMrrCents({
        mrrCents: 1500,
        offerType: "downgrade",
        accepted: true,
        downgradePriceCents: 1900,
      }),
      1500
    );
    assert.equal(clampDiscountPercent(120), 95);
    assert.equal(clampDiscountPercent(-5), 0);
  });

  it("keeps save rate bounded within [0, 100]", () => {
    assert.equal(calculateSaveRate(0, 0), 0);
    assert.equal(calculateSaveRate(-5, 10), 0);
    assert.equal(calculateSaveRate(15, 10), 100);
    assert.equal(calculateSaveRate(7, 10), 70);
    assert.equal(calculateSaveRate(2, 3), 66.7);
  });
});

describe("Rule routing for every exit reason", () => {
  const sampleRules: OfferRule[] = EXIT_REASON_CODES.map((code, idx) => ({
    id: `r_${code}`,
    project_id: "proj_default",
    reason_code: code,
    reason_label: code,
    offer_type: code === "temporary_pause" ? "pause" : code === "other" ? "downgrade" : "discount",
    headline: `Offer for ${code}`,
    description: `Description for ${code}`,
    cta_label: `Accept ${code}`,
    discount_percent: 30,
    duration_months: 3,
    pause_months: 1,
    downgrade_plan_name: "Starter Lite",
    downgrade_price_cents: 1900,
    active: true,
    priority: idx + 1,
    updated_at: new Date().toISOString(),
  }));

  it("routes every canonical exit reason to its matching active rule", () => {
    for (const code of EXIT_REASON_CODES) {
      const matched = selectOfferRule(sampleRules, code);
      assert.equal(matched.reason_code, code);
      assert.equal(matched.id, `r_${code}`);
    }
  });

  it("falls back to active 'other' rule when the exact reason rule is inactive", () => {
    const mutated = sampleRules.map((r) =>
      r.reason_code === "too_expensive" ? { ...r, active: false } : r
    );
    const matched = selectOfferRule(mutated, "too_expensive");
    assert.equal(matched.reason_code, "other");
  });

  it("returns built-in safe fallback when all rules are inactive", () => {
    const allDisabled = sampleRules.map((r) => ({ ...r, active: false }));
    const matched = selectOfferRule(allDisabled, "technical_issues");
    assert.equal(matched.id, "fallback-rule");
    assert.equal(matched.active, true);
  });
});

describe("Enterprise Open-Core (ee/) boundary", () => {
  it("fails closed without a valid POTSTICKERS_EE_LICENSE_KEY and unlocks with valid key", () => {
    const original = process.env.POTSTICKERS_EE_LICENSE_KEY;
    try {
      delete process.env.POTSTICKERS_EE_LICENSE_KEY;
      assert.equal(getEnterpriseLicenseStatus().licensed, false);
      assert.throws(() =>
        configureSamlSso({
          workspaceId: "ws_1",
          entityId: "https://idp.example.com",
          ssoUrl: "https://idp.example.com/sso",
          x509CertificatePem: "CERT",
          enforceForAllMembers: true,
        })
      );

      process.env.POTSTICKERS_EE_LICENSE_KEY = "ps_ee_0123456789abcdef0123456789abcdef";
      assert.equal(getEnterpriseLicenseStatus().licensed, true);
      const bucketA = assignExperimentVariant(
        {
          id: "exp_1",
          reasonCode: "too_expensive",
          controlRuleId: "r_ctrl",
          variantRuleId: "r_var",
          trafficSplitPercent: 50,
        },
        "cus_123"
      );
      const bucketB = assignExperimentVariant(
        {
          id: "exp_1",
          reasonCode: "too_expensive",
          controlRuleId: "r_ctrl",
          variantRuleId: "r_var",
          trafficSplitPercent: 50,
        },
        "cus_123"
      );
      assert.deepEqual(bucketA, bucketB);
    } finally {
      if (original === undefined) delete process.env.POTSTICKERS_EE_LICENSE_KEY;
      else process.env.POTSTICKERS_EE_LICENSE_KEY = original;
    }
  });
});
