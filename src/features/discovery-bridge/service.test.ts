import { describe, expect, it } from "vitest";
import { buildDiscoveryRadarInputForUser } from "@/features/discovery-bridge/service";
import { buildDiscoveryCandidate } from "@/features/discovery-bridge/test-fixtures";

describe("discovery-bridge/service — buildDiscoveryRadarInputForUser", () => {
  it("1. produces one FusedSituation + one matching CauseAttributionResult per eligible candidate", () => {
    const result = buildDiscoveryRadarInputForUser([buildDiscoveryCandidate()], [], []);
    expect(result.situations).toHaveLength(1);
    expect(result.causeAttributions).toHaveLength(1);
    expect(result.causeAttributions[0].situationId).toBe(result.situations[0].id);
  });

  it("2. an empty candidate list produces an empty, honest result — never throws", () => {
    const result = buildDiscoveryRadarInputForUser([], [], []);
    expect(result).toEqual({ situations: [], causeAttributions: [] });
  });

  it("3. a candidate that fails conversion (no enrichment) is simply skipped, not an error", () => {
    const result = buildDiscoveryRadarInputForUser(
      [buildDiscoveryCandidate({ enrichment: null })],
      [],
      [],
    );
    expect(result.situations).toEqual([]);
  });

  it("4. determinism — identical input produces an identical result", () => {
    const candidates = [buildDiscoveryCandidate()];
    const a = buildDiscoveryRadarInputForUser(candidates, [], []);
    const b = buildDiscoveryRadarInputForUser(candidates, [], []);
    expect(a).toEqual(b);
  });
});
