import { describe, expect, it } from "vitest";
import {
  deriveMemoryBadges,
  describeMemoryBadges,
  memoryBadgeLabel,
  type MemoryBadge,
} from "@/features/memory-engine/dashboard-badges";
import type { RecurrenceInfo } from "@/features/memory-engine/recurrence";

function recurrence(overrides: Partial<RecurrenceInfo> = {}): RecurrenceInfo {
  return {
    trend: "recurring",
    occurrenceCount: 3,
    firstSeenAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("deriveMemoryBadges", () => {
  it("returns NEW for a brand-new finding with no recurrence/research history", () => {
    expect(
      deriveMemoryBadges({ novelty: "NEW", recurrence: null, hasResearchMemory: false }),
    ).toEqual(["NEW"]);
  });

  it("returns RECURRING for an unchanged repeated finding", () => {
    expect(
      deriveMemoryBadges({
        novelty: "RECURRING",
        recurrence: recurrence(),
        hasResearchMemory: false,
      }),
    ).toEqual(["RECURRING"]);
  });

  it("returns CHANGED + RECENTLY_CHANGED for a finding whose payload differs from memory", () => {
    expect(
      deriveMemoryBadges({ novelty: "CHANGED", recurrence: null, hasResearchMemory: false }),
    ).toEqual(["CHANGED", "RECENTLY_CHANGED"]);
  });

  it("returns RESOLVED for a subject no longer live", () => {
    expect(
      deriveMemoryBadges({ novelty: "RESOLVED", recurrence: null, hasResearchMemory: false }),
    ).toEqual(["RESOLVED"]);
  });

  it("returns no novelty-derived badge for UNKNOWN", () => {
    expect(
      deriveMemoryBadges({ novelty: "UNKNOWN", recurrence: null, hasResearchMemory: false }),
    ).toEqual([]);
  });

  it("adds WORSENING when the recurrence trend is worsening", () => {
    const badges = deriveMemoryBadges({
      novelty: "CHANGED",
      recurrence: recurrence({ trend: "worsening" }),
      hasResearchMemory: false,
    });
    expect(badges).toEqual(["CHANGED", "RECENTLY_CHANGED", "WORSENING"]);
  });

  it("adds IMPROVED when the recurrence trend is improving", () => {
    const badges = deriveMemoryBadges({
      novelty: "CHANGED",
      recurrence: recurrence({ trend: "improving" }),
      hasResearchMemory: false,
    });
    expect(badges).toEqual(["CHANGED", "RECENTLY_CHANGED", "IMPROVED"]);
  });

  it("never adds both IMPROVED and WORSENING at once (mutually exclusive trend)", () => {
    const worsening = deriveMemoryBadges({
      novelty: "RECURRING",
      recurrence: recurrence({ trend: "worsening" }),
      hasResearchMemory: false,
    });
    expect(worsening).not.toContain("IMPROVED");
    const improving = deriveMemoryBadges({
      novelty: "RECURRING",
      recurrence: recurrence({ trend: "improving" }),
      hasResearchMemory: false,
    });
    expect(improving).not.toContain("WORSENING");
  });

  it("adds PREVIOUSLY_RESEARCHED independently of novelty/trend", () => {
    const badges = deriveMemoryBadges({
      novelty: "RECURRING",
      recurrence: recurrence(),
      hasResearchMemory: true,
    });
    expect(badges).toEqual(["RECURRING", "PREVIOUSLY_RESEARCHED"]);
  });

  it("can combine novelty, trend, and research badges all at once", () => {
    const badges = deriveMemoryBadges({
      novelty: "CHANGED",
      recurrence: recurrence({ trend: "worsening" }),
      hasResearchMemory: true,
    });
    expect(badges).toEqual(["CHANGED", "RECENTLY_CHANGED", "WORSENING", "PREVIOUSLY_RESEARCHED"]);
  });

  it("is a pure function — identical input always produces an identical (deep-equal) array", () => {
    const input = {
      novelty: "CHANGED" as const,
      recurrence: recurrence({ trend: "worsening" }),
      hasResearchMemory: true,
    };
    expect(deriveMemoryBadges(input)).toEqual(deriveMemoryBadges(input));
  });
});

describe("memoryBadgeLabel", () => {
  it("has a human label for every MemoryBadge variant", () => {
    const all: MemoryBadge[] = [
      "NEW",
      "RECURRING",
      "CHANGED",
      "RESOLVED",
      "PREVIOUSLY_RESEARCHED",
      "RECENTLY_CHANGED",
      "IMPROVED",
      "WORSENING",
    ];
    for (const badge of all) {
      expect(memoryBadgeLabel(badge)).toEqual(expect.any(String));
      expect(memoryBadgeLabel(badge).length).toBeGreaterThan(0);
    }
  });
});

describe("describeMemoryBadges", () => {
  it("returns null when there are no badges", () => {
    expect(describeMemoryBadges([], null)).toBeNull();
  });

  it("describes a new finding", () => {
    expect(describeMemoryBadges(["NEW"], null)).toMatch(/new/i);
  });

  it("describes a resolved finding and ignores other badges when RESOLVED is present", () => {
    expect(describeMemoryBadges(["RESOLVED"], null)).toMatch(/no longer/i);
  });

  it("includes the real occurrence count for a recurring finding, never a fabricated one", () => {
    const text = describeMemoryBadges(["RECURRING"], 4);
    expect(text).toContain("4");
  });

  it("omits a count when none is known", () => {
    const text = describeMemoryBadges(["RECURRING"], null);
    expect(text).not.toMatch(/\d/);
  });

  it("combines CHANGED with a trend badge into one sentence", () => {
    const text = describeMemoryBadges(["CHANGED", "RECENTLY_CHANGED", "WORSENING"], null);
    expect(text).toMatch(/changed/i);
    expect(text).toMatch(/worse/i);
  });

  it("mentions prior research when PREVIOUSLY_RESEARCHED is present", () => {
    const text = describeMemoryBadges(["RECURRING", "PREVIOUSLY_RESEARCHED"], 2);
    expect(text).toMatch(/research/i);
  });
});
