import type { GlobalCandidateState } from "@/features/market-scanner/types";

/** Test-only fixture builders for the Discovery Bridge module — never imported by production code. */

export const BRIDGE_FIXTURE_EVALUATED_AT = "2026-08-13T14:00:00.000Z";

export function buildDiscoveryCandidate(
  overrides: Partial<GlobalCandidateState> = {},
): GlobalCandidateState {
  return {
    candidateId: "global:us-stock:NVDA",
    symbol: "NVDA",
    name: "NVIDIA Corp",
    assetClass: "us-stock",
    coverage: "SUPPORTED",
    cheapPulse: {
      symbol: "NVDA",
      name: "NVIDIA Corp",
      assetClass: "us-stock",
      coverage: "SUPPORTED",
      price: 120,
      changePercent: 9.2,
      currency: "USD",
      isSimulated: false,
      observedAt: BRIDGE_FIXTURE_EVALUATED_AT,
    },
    filter: { qualifies: true, reasonCodes: ["fixture"] },
    enrichment: { momentumPercent: 12.5, momentumWindowTradingDays: 20, reasonCodes: ["fixture"] },
    enrichmentComputedAt: BRIDGE_FIXTURE_EVALUATED_AT,
    isSimulated: false,
    firstDetectedAt: BRIDGE_FIXTURE_EVALUATED_AT,
    lastObservedAt: BRIDGE_FIXTURE_EVALUATED_AT,
    updatedAt: BRIDGE_FIXTURE_EVALUATED_AT,
    ...overrides,
  };
}
