import crypto from "crypto";
import { assertEnterpriseFeature } from "./license";

export interface OfferExperiment {
  id: string;
  reasonCode: string;
  controlRuleId: string;
  variantRuleId: string;
  trafficSplitPercent: number;
}

/**
 * Deterministic bucket assignment for A/B retention offer testing (Enterprise).
 */
export function assignExperimentVariant(
  experiment: OfferExperiment,
  customerId: string
): { bucket: "control" | "variant"; ruleId: string } {
  assertEnterpriseFeature("ab_experiments");
  const hash = crypto
    .createHash("sha256")
    .update(`${experiment.id}:${customerId}`)
    .digest();
  const bucketValue = hash[0] % 100;
  const isVariant = bucketValue < Math.max(0, Math.min(100, experiment.trafficSplitPercent));
  return {
    bucket: isVariant ? "variant" : "control",
    ruleId: isVariant ? experiment.variantRuleId : experiment.controlRuleId,
  };
}
