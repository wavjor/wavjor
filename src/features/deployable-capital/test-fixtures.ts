import type { RawDeployableCapitalInput } from "@/features/deployable-capital/builder";

/** Never imported by production code — test-only fixture builders (repo convention, see CLAUDE.md Testing conventions). */
export function buildRawDeployableCapitalInput(
  overrides: Partial<RawDeployableCapitalInput> = {},
): RawDeployableCapitalInput {
  return {
    amount: null,
    totalCash: null,
    reservedCash: null,
    currency: null,
    updatedAt: null,
    ...overrides,
  };
}
