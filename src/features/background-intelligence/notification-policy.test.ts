import { describe, expect, it } from "vitest";
import {
  deriveNotificationCandidates,
  isNotificationEligible,
} from "@/features/background-intelligence/notification-policy";
import { signalToBackgroundItem } from "@/features/background-intelligence/presentation";
import { buildSignalRecordFixture } from "@/features/background-intelligence/test-fixtures";
import type { BackgroundIntelligenceItem } from "@/features/background-intelligence/types";

/** A CRITICAL, new, fully-evidentiary item — the baseline eligible case every test mutates. */
function buildEligibleItem(
  overrides: Partial<BackgroundIntelligenceItem> = {},
): BackgroundIntelligenceItem {
  return {
    ...signalToBackgroundItem(
      buildSignalRecordFixture({
        relevance: {
          tier: "HOLDING",
          positionWeightPercent: 30,
          portfolioConcentrationFlag: true,
          assetConcentrationFlag: true,
          reasons: [],
        },
      }),
    ),
    ...overrides,
  };
}

describe("isNotificationEligible", () => {
  it("a CRITICAL, new, fully-evidentiary, high-confidence item is eligible", () => {
    const item = buildEligibleItem();
    expect(item.attentionClass).toBe("CRITICAL");
    expect(isNotificationEligible(item)).toBe(true);
  });

  it("NOTABLE-tier items are never eligible, even if new and evidentiary", () => {
    const item = buildEligibleItem({ attentionClass: "NOTABLE" });
    expect(isNotificationEligible(item)).toBe(false);
  });

  it("WATCHING-tier items are never eligible", () => {
    const item = buildEligibleItem({ attentionClass: "WATCHING" });
    expect(isNotificationEligible(item)).toBe(false);
  });

  it("a recurring, unchanged item is never eligible, no matter how severe", () => {
    const item = buildEligibleItem({ isNewSinceLastView: false });
    expect(isNotificationEligible(item)).toBe(false);
  });

  it("simulated evidence is never eligible", () => {
    const item = buildEligibleItem({ isSimulated: true });
    expect(isNotificationEligible(item)).toBe(false);
  });

  it("non-evidentiary provenance (FALLBACK/MOCK/UNAVAILABLE) is never eligible", () => {
    const item = buildEligibleItem({ provenance: "FALLBACK" });
    expect(isNotificationEligible(item)).toBe(false);
  });

  it("a caveated item (trustCaveat set) is never eligible, regardless of the reason", () => {
    const item = buildEligibleItem({ trustCaveat: "Live data was unavailable for this check." });
    expect(isNotificationEligible(item)).toBe(false);
  });

  it("INSUFFICIENT confidence is never eligible", () => {
    const item = buildEligibleItem({ confidenceLabel: "INSUFFICIENT" });
    expect(isNotificationEligible(item)).toBe(false);
  });

  it("LOW confidence is never eligible", () => {
    const item = buildEligibleItem({ confidenceLabel: "LOW" });
    expect(isNotificationEligible(item)).toBe(false);
  });

  it("MODERATE confidence on an otherwise-eligible CRITICAL item is eligible", () => {
    const item = buildEligibleItem({ confidenceLabel: "MODERATE" });
    expect(isNotificationEligible(item)).toBe(true);
  });
});

describe("deriveNotificationCandidates", () => {
  it("returns one candidate per eligible item, mapping title/message/symbol straight through", () => {
    const item = buildEligibleItem();
    const candidates = deriveNotificationCandidates([item]);
    expect(candidates).toEqual([
      {
        sourceItemId: item.id,
        type: "system",
        title: item.title,
        message: item.whyItMatters,
        symbol: item.symbol,
      },
    ]);
  });

  it("drops ineligible items entirely — never produces a placeholder candidate for them", () => {
    const ineligible = buildEligibleItem({ attentionClass: "NOTABLE" });
    expect(deriveNotificationCandidates([ineligible])).toEqual([]);
  });

  it("de-duplicates by source item id even if the same item appears twice in input", () => {
    const item = buildEligibleItem();
    const candidates = deriveNotificationCandidates([item, item]);
    expect(candidates).toHaveLength(1);
  });

  it("an empty input list produces an empty, non-error result", () => {
    expect(deriveNotificationCandidates([])).toEqual([]);
  });
});
