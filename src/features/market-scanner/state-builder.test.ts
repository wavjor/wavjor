import { describe, expect, it } from "vitest";
import { buildGlobalCandidateState, candidateIdFor } from "@/features/market-scanner/state-builder";
import {
  buildCheapPulseSnapshot,
  buildGlobalCandidateState as buildFixtureCandidateState,
  SCANNER_FIXTURE_EVALUATED_AT,
} from "@/features/market-scanner/test-fixtures";

describe("market-scanner/state-builder — candidateIdFor", () => {
  it("is deterministic and stable", () => {
    expect(candidateIdFor("us-stock", "NVDA")).toBe("global:us-stock:NVDA");
    expect(candidateIdFor("us-stock", "NVDA")).toBe(candidateIdFor("us-stock", "NVDA"));
  });
});

describe("market-scanner/state-builder — buildGlobalCandidateState", () => {
  it("1. a brand-new candidate (no previous record) gets firstDetectedAt = this evaluation", () => {
    const pulse = buildCheapPulseSnapshot();
    const result = buildGlobalCandidateState(
      pulse,
      { qualifies: true, reasonCodes: [] },
      null,
      SCANNER_FIXTURE_EVALUATED_AT,
      null,
    );
    expect(result.firstDetectedAt).toBe(SCANNER_FIXTURE_EVALUATED_AT);
    expect(result.candidateId).toBe("global:us-stock:NVDA");
  });

  it("2. firstDetectedAt is preserved across scans for the same candidate — evolves in place, one canonical record", () => {
    const previous = buildFixtureCandidateState({ firstDetectedAt: "2026-08-01T00:00:00.000Z" });
    const pulse = buildCheapPulseSnapshot();
    const result = buildGlobalCandidateState(
      pulse,
      { qualifies: true, reasonCodes: [] },
      null,
      SCANNER_FIXTURE_EVALUATED_AT,
      previous,
    );
    expect(result.firstDetectedAt).toBe("2026-08-01T00:00:00.000Z");
    expect(result.lastObservedAt).toBe(SCANNER_FIXTURE_EVALUATED_AT);
  });

  it("3. carries isSimulated verbatim from the pulse", () => {
    const pulse = buildCheapPulseSnapshot({ isSimulated: true });
    const result = buildGlobalCandidateState(
      pulse,
      { qualifies: false, reasonCodes: [] },
      null,
      SCANNER_FIXTURE_EVALUATED_AT,
      null,
    );
    expect(result.isSimulated).toBe(true);
  });

  it("4. enrichment is null when the candidate didn't qualify for enrichment this scan", () => {
    const pulse = buildCheapPulseSnapshot();
    const result = buildGlobalCandidateState(
      pulse,
      { qualifies: false, reasonCodes: [] },
      null,
      SCANNER_FIXTURE_EVALUATED_AT,
      null,
    );
    expect(result.enrichment).toBeNull();
  });

  it("5. determinism — identical input produces an identical record", () => {
    const pulse = buildCheapPulseSnapshot();
    const filter = { qualifies: true, reasonCodes: ["a"] };
    const build = () =>
      buildGlobalCandidateState(pulse, filter, null, SCANNER_FIXTURE_EVALUATED_AT, null);
    expect(build()).toEqual(build());
  });
});
