import { assertEnterpriseFeature } from "./license";

export interface SamlProviderConfig {
  workspaceId: string;
  entityId: string;
  ssoUrl: string;
  x509CertificatePem: string;
  enforceForAllMembers: boolean;
}

export function configureSamlSso(config: SamlProviderConfig): {
  configured: boolean;
  workspaceId: string;
} {
  assertEnterpriseFeature("sso_saml");
  return {
    configured: Boolean(config.entityId && config.ssoUrl),
    workspaceId: config.workspaceId,
  };
}
