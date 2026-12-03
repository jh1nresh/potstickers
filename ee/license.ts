/**
 * Potstickers Enterprise Edition (ee/) License Boundary
 *
 * Core retention flows, dynamic offers, Stripe webhooks, and failed-payment dunning
 * are open-source under GNU AGPL-3.0.
 *
 * Modules inside `/ee` are commercial extensions (SSO/SAML, multi-workspace RBAC,
 * A/B offer experiments) gated cleanly behind `POTSTICKERS_EE_LICENSE_KEY`.
 */

export type EnterpriseFeature = "sso_saml" | "multi_workspace" | "ab_experiments";

export interface EnterpriseLicenseStatus {
  licensed: boolean;
  edition: "community-agpl" | "enterprise";
  features: Record<EnterpriseFeature, boolean>;
  licenseHint: string;
}

export function getEnterpriseLicenseStatus(): EnterpriseLicenseStatus {
  const key = process.env.POTSTICKERS_EE_LICENSE_KEY?.trim() || "";
  const validFormat = /^ps_ee_[a-f0-9]{24,}$/i.test(key);

  return {
    licensed: validFormat,
    edition: validFormat ? "enterprise" : "community-agpl",
    features: {
      sso_saml: validFormat,
      multi_workspace: validFormat,
      ab_experiments: validFormat,
    },
    licenseHint: validFormat
      ? `${key.slice(0, 12)}...`
      : "Community AGPL-3.0 (set POTSTICKERS_EE_LICENSE_KEY to enable EE modules)",
  };
}

export function assertEnterpriseFeature(feature: EnterpriseFeature): void {
  const status = getEnterpriseLicenseStatus();
  if (!status.features[feature]) {
    throw new Error(
      `Enterprise feature "${feature}" requires a valid POTSTICKERS_EE_LICENSE_KEY or Potstickers Cloud Pro/Enterprise.`
    );
  }
}
