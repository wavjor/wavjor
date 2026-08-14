import { describe, expect, it } from "vitest";
import { dedupeEvidence } from "@/features/evidence-engine/dedup";
import { fromCauseSnapshot } from "@/features/evidence-engine/adapters/cause-driver-evidence";
import { buildCauseDriver, buildCauseSnapshot, FIXTURE_NOW } from "@/features/evidence-engine/test-fixtures";
import type { EvidenceItem } from "@/features/evidence-engine/types";

function withObservedAt(item: EvidenceItem, observedAt: string): EvidenceItem {
  return { ...item, observedAt };
}

describe("dedupeEvidence", () => {
  it("passes through distinct items unchanged", () => {
    const snapshot = buildCauseSnapshot({
      primaryDriver: buildCauseDriver({ driverType: "MOMENTUM", evidenceRefId: "ref-1" }),
      supportingDrivers: [buildCauseDriver({ driverType: "VOLUME", evidenceRefId: "ref-2" })],
    });
    const items = fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW);
    expect(dedupeEvidence(items)).toHaveLength(2);
  });

  it("collapses two items with the same id into one", () => {
    const snapshot = buildCauseSnapshot({ primaryDriver: buildCauseDriver({ driverType: "MOMENTUM" }) });
    const [item] = fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW);
    const deduped = dedupeEvidence([item, { ...item }]);
    expect(deduped).toHaveLength(1);
  });

  it("keeps the more recently observed item on a collision", () => {
    const snapshot = buildCauseSnapshot({ primaryDriver: buildCauseDriver({ driverType: "MOMENTUM" }) });
    const [item] = fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW);
    const older = withObservedAt(item, "2026-08-01T00:00:00.000Z");
    const newer = withObservedAt(item, "2026-08-14T00:00:00.000Z");
    const deduped = dedupeEvidence([older, newer]);
    expect(deduped[0].observedAt).toBe(newer.observedAt);
  });

  it("handles an empty array", () => {
    expect(dedupeEvidence([])).toEqual([]);
  });
});
