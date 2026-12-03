import { assertEnterpriseFeature } from "./license";

export interface WorkspaceDefinition {
  id: string;
  slug: string;
  name: string;
  stripeAccountId?: string;
}

export function createEnterpriseWorkspace(input: Omit<WorkspaceDefinition, "id">): WorkspaceDefinition {
  assertEnterpriseFeature("multi_workspace");
  return {
    id: `ws_${input.slug}`,
    ...input,
  };
}
