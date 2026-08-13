import { describe, expect, it } from "vitest";
import {
  buildDiscoveryCauseAttribution,
  buildDiscoverySituation,
} from "@/features/discovery-bridge/converter";
import { buildDiscoveryCandidate } from "@/features/discovery-bridge/test-fixtures";

describe("discovery-bridge/converter — buildDiscoverySituation", () => {
  it("1. a real, qualifying, enriched candidate becomes a real ASSET_MOVE FusedSituation", () => {
    const bundle = buildDiscoverySituation(buildDiscoveryCandidate());
    expect(bundle).not.toBeNull();
    expect(bundle?.situation.situationType).toBe("ASSET_MOVE");
    expect(bundle?.situation.primaryEntity).toBe("NVDA");
    expect(bundle?.situation.direction).toBe("POSITIVE");
    expect(bundle?.situation.isSimulated).toBe(false);
  });

  it("2. a simulated candidate never becomes a situation", () => {
    const bundle = buildDiscoverySituation(buildDiscoveryCandidate({ isSimulated: true }));
    expect(bundle).toBeNull();
  });

  it("3. a non-qualifying candidate never becomes a situation", () => {
    const bundle = buildDiscoverySituation(
      buildDiscoveryCandidate({ filter: { qualifies: false, reasonCodes: [] } }),
    );
    expect(bundle).toBeNull();
  });

  it("4. a candidate with no enrichment (Selective Enrichment never ran) never becomes a situation", () => {
    const bundle = buildDiscoverySituation(buildDiscoveryCandidate({ enrichment: null }));
    expect(bundle).toBeNull();
  });

  it("5. a real negative move produces a NEGATIVE-direction situation", () => {
    const bundle = buildDiscoverySituation(
      buildDiscoveryCandidate({
        cheapPulse: {
          ...buildDiscoveryCandidate().cheapPulse,
          changePercent: -7.5,
        },
      }),
    );
    expect(bundle?.situation.direction).toBe("NEGATIVE");
  });

  it("6. scope is honestly UNKNOWN — no sector/market comparison exists in this pipeline", () => {
    const bundle = buildDiscoverySituation(buildDiscoveryCandidate());
    expect(bundle?.situation.scope).toBe("UNKNOWN");
  });

  it("7. determinism — identical input produces an identical bundle", () => {
    const candidate = buildDiscoveryCandidate();
    const a = buildDiscoverySituation(candidate);
    const b = buildDiscoverySituation(candidate);
    expect(a).toEqual(b);
  });
});

describe("discovery-bridge/converter — buildDiscoveryCauseAttribution (real Cause Attribution engine)", () => {
  it("8. Scenario C — a single, non-catalyst momentum driver never earns more than CAUSE_UNKNOWN", () => {
    const bundle = buildDiscoverySituation(buildDiscoveryCandidate())!;
    const result = buildDiscoveryCauseAttribution(bundle);
    expect(result.classification).toBe("CAUSE_UNKNOWN");
    expect(result.primaryDriver).toBeNull();
  });

  it("9. the momentum evidence is still preserved as a real supporting driver, never discarded", () => {
    const bundle = buildDiscoverySituation(buildDiscoveryCandidate())!;
    const result = buildDiscoveryCauseAttribution(bundle);
    expect(result.supportingDrivers).toHaveLength(1);
    expect(result.supportingDrivers[0].driverType).toBe("MOMENTUM");
    expect(result.supportingDrivers[0].rawMetricValue).toBeCloseTo(12.5);
  });

  it("10. the cause result's situationId matches the FusedSituation's own id, so Radar can find it", () => {
    const bundle = buildDiscoverySituation(buildDiscoveryCandidate())!;
    const result = buildDiscoveryCauseAttribution(bundle);
    expect(result.situationId).toBe(bundle.situation.id);
  });

  it("11. never simulated, never fabricates a live-looking event cause (no financialEvents supplied at all)", () => {
    const bundle = buildDiscoverySituation(buildDiscoveryCandidate())!;
    expect(bundle.facts.financialEvents).toEqual([]);
    const result = buildDiscoveryCauseAttribution(bundle);
    expect(result.isSimulated).toBe(false);
  });
});
