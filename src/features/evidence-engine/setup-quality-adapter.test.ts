import { describe, expect, it } from "vitest";
import { toRadarEvidenceQualityShape } from "@/features/evidence-engine/setup-quality-adapter";
import { computeEvidenceCoverage } from "@/features/evidence-engine/coverage";
import { fromCauseSnapshot } from "@/features/evidence-engine/adapters/cause-driver-evidence";
import { buildCauseDriver, buildCauseSnapshot, FIXTURE_NOW } from "@/features/evidence-engine/test-fixtures";

describe("toRadarEvidenceQualityShape", () => {
  it("mirrors independent supportive family count, capped by real distinct families present", () => {
    const snapshot = buildCauseSnapshot({
      primaryDriver: buildCauseDriver({ driverType: "MOMENTUM", evidenceRefId: "ref-1" }),
      supportingDrivers: [
        buildCauseDriver({ driverType: "VOLUME", evidenceRefId: "ref-2" }),
        buildCauseDriver({ driverType: "RELATIVE_STRENGTH", evidenceRefId: "ref-3" }),
      ],
    });
    const items = fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW);
    const coverage = computeEvidenceCoverage(items);
    expect(toRadarEvidenceQualityShape(coverage).familyCount).toBe(3);
  });

  it("excludes contradictory-only families from the supportive count", () => {
    const snapshot = buildCauseSnapshot({
      primaryDriver: null,
      contradictingEvidence: [{ evidenceRefId: "ref-1", driverType: "VOLUME", direction: "NEGATIVE", reasonCode: "x" }],
    });
    const items = fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW);
    const coverage = computeEvidenceCoverage(items);
    expect(toRadarEvidenceQualityShape(coverage).familyCount).toBe(0);
  });

  it("returns 0 for an empty coverage — never a fabricated positive floor", () => {
    const coverage = computeEvidenceCoverage([]);
    expect(toRadarEvidenceQualityShape(coverage).familyCount).toBe(0);
  });
});
