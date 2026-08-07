import { describe, expect, it } from "vitest";
import {
  allMemoryTypes,
  getDecayPolicy,
  getDefaultScopeHint,
  getMinWriteConfidence,
} from "@/features/memory-engine/taxonomy";

const EXPECTED_TYPES = [
  "PRIOR_FINDING",
  "PRIOR_RESEARCH",
  "RECURRENCE",
  "EXPLICIT_PREFERENCE",
  "INFERRED_PREFERENCE",
  "DISMISSAL",
  "EVENT_SUMMARY",
  "SOURCE_RELIABILITY",
  "NEXT_CONSIDERATION_HISTORY",
];

describe("allMemoryTypes", () => {
  it("enumerates exactly the nine required memory types", () => {
    expect(new Set(allMemoryTypes())).toEqual(new Set(EXPECTED_TYPES));
  });
});

describe("taxonomy defaults", () => {
  it("gives every memory type a decay policy and a scope hint", () => {
    for (const type of allMemoryTypes()) {
      const decay = getDecayPolicy(type);
      expect(decay).toBeTruthy();
      expect(getDefaultScopeHint(type).length).toBeGreaterThan(0);
      expect(getMinWriteConfidence(type)).toBeGreaterThanOrEqual(0);
    }
  });

  it("EXPLICIT_PREFERENCE never decays", () => {
    const decay = getDecayPolicy("EXPLICIT_PREFERENCE");
    expect(decay.halfLifeDays).toBeNull();
    expect(decay.staleAfterDays).toBeNull();
    expect(decay.expireAfterDays).toBeNull();
  });

  it("PRIOR_RESEARCH has no day-based decay — governed by explicitExpiresAt instead", () => {
    const decay = getDecayPolicy("PRIOR_RESEARCH");
    expect(decay.halfLifeDays).toBeNull();
    expect(decay.staleAfterDays).toBeNull();
    expect(decay.expireAfterDays).toBeNull();
  });

  it("PRIOR_FINDING decays over time", () => {
    const decay = getDecayPolicy("PRIOR_FINDING");
    expect(decay.halfLifeDays).not.toBeNull();
    expect(decay.staleAfterDays).not.toBeNull();
    expect(decay.expireAfterDays).not.toBeNull();
  });

  it("only INFERRED_PREFERENCE carries a nonzero write-confidence floor by default", () => {
    for (const type of allMemoryTypes()) {
      if (type === "INFERRED_PREFERENCE") {
        expect(getMinWriteConfidence(type)).toBeGreaterThan(0);
      } else {
        expect(getMinWriteConfidence(type)).toBe(0);
      }
    }
  });

  it("scope hints map to real MemoryScope kinds", () => {
    const validKinds = new Set([
      "user-private",
      "portfolio-specific",
      "asset-specific",
      "market-wide",
      "system-global",
    ]);
    for (const type of allMemoryTypes()) {
      for (const kind of getDefaultScopeHint(type)) {
        expect(validKinds.has(kind)).toBe(true);
      }
    }
  });
});
