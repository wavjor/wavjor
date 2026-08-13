import type { CheapPulseSnapshot, GlobalCandidateState } from "@/features/market-scanner/types";

/** Test-only fixture builders for the Market Scanner module — never imported by production code. */

export const SCANNER_FIXTURE_EVALUATED_AT = "2026-08-13T12:00:00.000Z";

export function buildCheapPulseSnapshot(
  overrides: Partial<CheapPulseSnapshot> = {},
): CheapPulseSnapshot {
  return {
    symbol: "NVDA",
    name: "NVIDIA Corp",
    assetClass: "us-stock",
    coverage: "SUPPORTED",
    price: 120,
    changePercent: 6.2,
    currency: "USD",
    isSimulated: false,
    observedAt: SCANNER_FIXTURE_EVALUATED_AT,
    ...overrides,
  };
}

export function buildGlobalCandidateState(
  overrides: Partial<GlobalCandidateState> = {},
): GlobalCandidateState {
  const pulse = buildCheapPulseSnapshot();
  return {
    candidateId: "global:us-stock:NVDA",
    symbol: "NVDA",
    name: "NVIDIA Corp",
    assetClass: "us-stock",
    coverage: "SUPPORTED",
    cheapPulse: pulse,
    filter: { qualifies: true, reasonCodes: ["fixture"] },
    enrichment: { momentumPercent: 8, momentumWindowTradingDays: 20, reasonCodes: ["fixture"] },
    enrichmentComputedAt: SCANNER_FIXTURE_EVALUATED_AT,
    isSimulated: false,
    firstDetectedAt: SCANNER_FIXTURE_EVALUATED_AT,
    lastObservedAt: SCANNER_FIXTURE_EVALUATED_AT,
    updatedAt: SCANNER_FIXTURE_EVALUATED_AT,
    ...overrides,
  };
}
