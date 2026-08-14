import { describe, expect, it } from "vitest";
import { computeEvidenceCoverage } from "@/features/evidence-engine/coverage";
import { fromCauseSnapshot } from "@/features/evidence-engine/adapters/cause-driver-evidence";
import { buildCauseContradiction, buildCauseDriver, buildCauseSnapshot, FIXTURE_NOW } from "@/features/evidence-engine/test-fixtures";
import { EVIDENCE_FAMILIES } from "@/features/evidence-engine/types";

describe("computeEvidenceCoverage", () => {
  it("counts every family present, regardless of how many items it has (never raw item count)", () => {
    const snapshot = buildCauseSnapshot({
      primaryDriver: buildCauseDriver({ driverType: "MOMENTUM", evidenceRefId: "ref-1" }),
      supportingDrivers: [
        buildCauseDriver({ driverType: "MOMENTUM", evidenceRefId: "ref-2" }),
        buildCauseDriver({ driverType: "MOMENTUM", evidenceRefId: "ref-3" }),
      ],
    });
    const items = fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW);
    const coverage = computeEvidenceCoverage(items);
    expect(coverage.independentFamilyCount).toBe(1);
    expect(coverage.supportiveItemCount).toBe(3);
  });

  it("counts distinct families across different driver types as independent", () => {
    const snapshot = buildCauseSnapshot({
      primaryDriver: buildCauseDriver({ driverType: "MOMENTUM", evidenceRefId: "ref-1" }),
      supportingDrivers: [
        buildCauseDriver({ driverType: "VOLUME", evidenceRefId: "ref-2" }),
        buildCauseDriver({ driverType: "RELATIVE_STRENGTH", evidenceRefId: "ref-3" }),
      ],
    });
    const items = fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW);
    const coverage = computeEvidenceCoverage(items);
    expect(coverage.independentFamilyCount).toBe(3);
  });

  it("buckets contradictory items into contradictoryFamilies and contradictoryItemCount", () => {
    const snapshot = buildCauseSnapshot({
      primaryDriver: buildCauseDriver({ driverType: "MOMENTUM" }),
      contradictingEvidence: [buildCauseContradiction({ driverType: "VOLUME" })],
    });
    const items = fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW);
    const coverage = computeEvidenceCoverage(items);
    expect(coverage.contradictoryFamilies).toContain("VOLUME_LIQUIDITY");
    expect(coverage.contradictoryItemCount).toBe(1);
  });

  it("lists every EvidenceFamily not present as unavailableFamilies", () => {
    const snapshot = buildCauseSnapshot({ primaryDriver: buildCauseDriver({ driverType: "MOMENTUM" }) });
    const items = fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW);
    const coverage = computeEvidenceCoverage(items);
    expect(coverage.unavailableFamilies).not.toContain("PRICE_MOMENTUM");
    expect(coverage.unavailableFamilies.length).toBe(EVIDENCE_FAMILIES.length - 1);
  });

  it("handles an empty item list — every family unavailable, zero counts", () => {
    const coverage = computeEvidenceCoverage([]);
    expect(coverage.independentFamilyCount).toBe(0);
    expect(coverage.unavailableFamilies).toEqual(EVIDENCE_FAMILIES);
    expect(coverage.supportiveItemCount).toBe(0);
    expect(coverage.contradictoryItemCount).toBe(0);
  });

  it("never computes a single final confidence/agreement number — only structural facts", () => {
    const coverage = computeEvidenceCoverage([]);
    expect(coverage).not.toHaveProperty("confidenceScore");
    expect(coverage).not.toHaveProperty("agreementScore");
  });
});
