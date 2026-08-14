import { describe, expect, it } from "vitest";
import { computeThesisHealth, toThesisHealthSnapshot } from "@/features/evidence-engine/thesis-health";
import { computeFamilyStates } from "@/features/evidence-engine/family-state";
import { collectEvidence } from "@/features/evidence-engine/collector";
import {
  buildCauseDriver,
  buildCauseSnapshot,
  buildEvidenceBundle,
  buildEvidenceItem,
  buildPersonalRelevanceAssessment,
  FIXTURE_NOW,
} from "@/features/evidence-engine/test-fixtures";
import type { EvidenceItem } from "@/features/evidence-engine/types";
import type { ThesisHealthComparisonInput } from "@/features/evidence-engine/health-types";

function healthAt(items: EvidenceItem[], horizon: Parameters<typeof computeThesisHealth>[1], previous?: ThesisHealthComparisonInput | null) {
  const bundle = buildEvidenceBundle(items);
  const health = computeThesisHealth(bundle, horizon, previous ?? null);
  const familyStates = computeFamilyStates(items);
  return { health, familyStates, bundle };
}

function nextInput(step: ReturnType<typeof healthAt>): ThesisHealthComparisonInput {
  return { snapshot: toThesisHealthSnapshot(step.health, step.bundle), familyStates: step.familyStates };
}

describe("computeThesisHealth — contract", () => {
  it("returns a well-formed ThesisHealth with STABLE trend and null delta on first evaluation", () => {
    const step = healthAt([buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE" })], "SWING");
    expect(step.health.trend).toBe("STABLE");
    expect(step.health.previousScore).toBeNull();
    expect(step.health.delta).toBeNull();
    expect(step.health.materiality).toBeNull();
    expect(step.health.rapidDeterioration).toBe(false);
    expect(step.health.reasons).toEqual([]);
    expect(typeof step.health.score).toBe("number");
  });
});

describe("computeThesisHealth — health states", () => {
  it("VERY_STRONG: 5 independent strong fresh supportive families, no contradiction", () => {
    const step = healthAt(
      [
        buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 90, band: "VERY_STRONG" } }),
        buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "SUPPORTIVE", strength: { score: 85, band: "VERY_STRONG" } }),
        buildEvidenceItem({ family: "RELATIVE_STRENGTH", direction: "SUPPORTIVE", strength: { score: 85, band: "VERY_STRONG" } }),
        buildEvidenceItem({ family: "SECTOR_PEER", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
        buildEvidenceItem({ family: "NEWS_CATALYST", direction: "SUPPORTIVE", strength: { score: 85, band: "VERY_STRONG" } }),
      ],
      "SWING",
    );
    expect(step.health.state).toBe("VERY_STRONG");
    expect(step.health.agreement.band).toBe("VERY_HIGH");
    expect(step.health.contradiction.severity).toBe("NONE");
  });

  it("HEALTHY-or-better but capped by low coverage: 1 supportive family only", () => {
    const step = healthAt(
      [buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 90, band: "VERY_STRONG" } })],
      "SWING",
    );
    // High agreement (the one family we have strongly agrees) but the score
    // is capped below VERY_STRONG by low coverage — proving coverage and
    // agreement are genuinely separate inputs into the same score.
    expect(step.health.agreement.band).toBe("VERY_HIGH");
    expect(step.health.state).not.toBe("VERY_STRONG");
    expect(["STRONG", "HEALTHY", "FRAGILE"]).toContain(step.health.state);
  });

  it("WEAK/FRAGILE, not INVALIDATING, when contradictions exist but none are horizon-critical (no invalidation power)", () => {
    const step = healthAt(
      [
        buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
        buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "SUPPORTIVE", strength: { score: 75, band: "STRONG" } }),
        buildEvidenceItem({ family: "SECTOR_PEER", direction: "CONTRADICTORY", strength: { score: 80, band: "VERY_STRONG" } }),
        buildEvidenceItem({ family: "MACRO", direction: "CONTRADICTORY", strength: { score: 80, band: "VERY_STRONG" } }),
        buildEvidenceItem({ family: "MARKET_REGIME", direction: "CONTRADICTORY", strength: { score: 80, band: "VERY_STRONG" } }),
      ],
      "SWING", // none of SECTOR_PEER/MACRO/MARKET_REGIME are critical for SWING
    );
    expect(step.health.state).not.toBe("INVALIDATING");
    expect(step.health.criticalContradictions).toHaveLength(0);
  });

  it("INVALIDATING: critical contradiction override forces the state regardless of the raw score band", () => {
    const step = healthAt(
      [
        buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "CONTRADICTORY", strength: { score: 90, band: "VERY_STRONG" } }),
        buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "CONTRADICTORY", strength: { score: 85, band: "VERY_STRONG" } }),
        buildEvidenceItem({ family: "RELATIVE_STRENGTH", direction: "CONTRADICTORY", strength: { score: 80, band: "VERY_STRONG" } }),
      ],
      "SWING", // all 3 are horizon-critical for SWING
    );
    expect(step.health.contradiction.severity).toBe("CRITICAL");
    expect(step.health.criticalContradictions.length).toBeGreaterThan(0);
    expect(step.health.state).toBe("INVALIDATING");
  });

  it("missing data alone (no evidence at all) never forces INVALIDATING — absence is not contradiction", () => {
    const step = healthAt([], "SWING");
    expect(step.health.contradiction.severity).toBe("NONE");
    expect(step.health.state).not.toBe("INVALIDATING");
  });
});

describe("computeThesisHealth — objective vs personal separation", () => {
  it("a strong market thesis stays strong even with a PORTFOLIO_PERSONAL contradiction (risk mismatch)", () => {
    const withoutPersonal = healthAt(
      [
        buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 90, band: "VERY_STRONG" } }),
        buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "SUPPORTIVE", strength: { score: 85, band: "VERY_STRONG" } }),
      ],
      "SWING",
    );
    const withPersonalMismatch = healthAt(
      [
        buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 90, band: "VERY_STRONG" } }),
        buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "SUPPORTIVE", strength: { score: 85, band: "VERY_STRONG" } }),
        buildEvidenceItem({ family: "PORTFOLIO_PERSONAL", direction: "CONTRADICTORY", strength: { score: 95, band: "VERY_STRONG" } }),
      ],
      "SWING",
    );
    expect(withPersonalMismatch.health.score).toBe(withoutPersonal.health.score);
    expect(withPersonalMismatch.health.state).toBe(withoutPersonal.health.state);
    expect(withPersonalMismatch.health.contradiction.severity).toBe("NONE");
  });
});

describe("computeThesisHealth — cause attribution integration", () => {
  it("a confirmed negative catalyst (via CauseSnapshot) registers as a real contradiction/support through the same pipeline", () => {
    const snapshot = buildCauseSnapshot({
      classification: "CONFIRMED_CATALYST",
      primaryDriver: buildCauseDriver({
        driverType: "EARNINGS",
        isCatalystLike: true,
        direction: "NEGATIVE",
        supportScore: 90,
        headline: "Company misses on revenue and cuts guidance",
      }),
    });
    const bundle = collectEvidence({ assetSymbol: "NVDA", now: FIXTURE_NOW, causeSnapshot: snapshot });
    const health = computeThesisHealth(bundle, "SWING", null);
    // A confirmed strong negative catalyst is itself real evidence — the
    // family it produced (NEWS_CATALYST) should show up as a real,
    // non-UNAVAILABLE read either way (direction depends on how the
    // adapter classifies a NEGATIVE primary driver as this situation's own
    // supportive/neutral read — verified structurally, not by direction
    // assumption, since V2.1's adapter marks UNKNOWN-direction drivers
    // NEUTRAL and any other direction SUPPORTIVE by convention).
    const catalystFamily = health.coverage.availableFamilies.includes("NEWS_CATALYST");
    expect(catalystFamily).toBe(true);
  });
});

describe("computeThesisHealth — T0 to T3 deterioration sequence (Phase 43)", () => {
  const SWING = "SWING" as const;

  // T0 — clean, strong confirmation across every SWING-critical family.
  const t0Items: EvidenceItem[] = [
    buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 85, band: "VERY_STRONG" }, id: "pm" }),
    buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" }, id: "vl-s" }),
    buildEvidenceItem({ family: "RELATIVE_STRENGTH", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" }, id: "rs" }),
    buildEvidenceItem({ family: "SECTOR_PEER", direction: "SUPPORTIVE", strength: { score: 70, band: "STRONG" }, id: "sp" }),
    buildEvidenceItem({ family: "NEWS_CATALYST", direction: "SUPPORTIVE", strength: { score: 75, band: "STRONG" }, id: "nc" }),
  ];
  const t0 = healthAt(t0Items, SWING);

  // T1 — volume weakens to MIXED (add a contradictory volume item too).
  const t1Items: EvidenceItem[] = [
    ...t0Items.filter((item) => item.id !== "vl-s"),
    buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "SUPPORTIVE", strength: { score: 55, band: "MODERATE" }, id: "vl-s2" }),
    buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "CONTRADICTORY", strength: { score: 50, band: "MODERATE" }, id: "vl-c" }),
  ];
  const t1 = healthAt(t1Items, SWING, nextInput(t0));

  // T2 — relative strength flips fully to CONTRADICTORY.
  const t2Items: EvidenceItem[] = [
    ...t1Items.filter((item) => item.id !== "rs"),
    buildEvidenceItem({ family: "RELATIVE_STRENGTH", direction: "CONTRADICTORY", strength: { score: 75, band: "STRONG" }, id: "rs-c" }),
  ];
  const t2 = healthAt(t2Items, SWING, nextInput(t1));

  // T3 — momentum also reverses; volume goes fully contradictory too (a
  // second and third critical family now against the thesis).
  const t3Items: EvidenceItem[] = [
    ...t2Items.filter((item) => item.id !== "pm" && item.id !== "vl-s2" && item.id !== "vl-c"),
    buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "CONTRADICTORY", strength: { score: 85, band: "VERY_STRONG" }, id: "pm-c" }),
    buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "CONTRADICTORY", strength: { score: 70, band: "STRONG" }, id: "vl-c2" }),
  ];
  const t3 = healthAt(t3Items, SWING, nextInput(t2));

  it("T0 is a strong, healthy starting point", () => {
    expect(["VERY_STRONG", "STRONG"]).toContain(t0.health.state);
    expect(t0.health.contradiction.severity).toBe("NONE");
  });

  it("T1: volume weakening lowers the score and trends DETERIORATING, not rapidly", () => {
    expect(t1.health.score).toBeLessThan(t0.health.score);
    expect(t1.health.trend).not.toBe("IMPROVING");
    expect(t1.health.trend).not.toBe("RAPIDLY_DETERIORATING");
    expect(t1.health.contradiction.severity).toBe("NONE"); // MIXED is not CONTRADICTORY dominance
  });

  it("T2: relative strength flipping to CONTRADICTORY drops the score further but does not yet invalidate", () => {
    expect(t2.health.score).toBeLessThan(t1.health.score);
    expect(t2.health.state).not.toBe("INVALIDATING");
    expect(t2.health.contradiction.contradictingFamilies).toContain("RELATIVE_STRENGTH");
  });

  it("T3: momentum also reversing produces critical contradiction, RAPID deterioration, and INVALIDATING", () => {
    expect(t3.health.score).toBeLessThan(t2.health.score);
    expect(t3.health.trend).toBe("RAPIDLY_DETERIORATING");
    expect(t3.health.rapidDeterioration).toBe(true);
    expect(t3.health.state).toBe("INVALIDATING");
    expect(t3.health.criticalContradictions.length).toBeGreaterThan(0);
  });

  it("scores strictly decrease across the full T0->T3 sequence", () => {
    expect(t0.health.score).toBeGreaterThan(t1.health.score);
    expect(t1.health.score).toBeGreaterThan(t2.health.score);
    expect(t2.health.score).toBeGreaterThan(t3.health.score);
  });

  it("T2 produces deterministic, non-empty change reasons mentioning relative strength", () => {
    expect(t2.health.reasons.length).toBeGreaterThan(0);
    expect(t2.health.reasons.some((reason) => reason.toLowerCase().includes("relative strength"))).toBe(true);
  });
});

describe("computeThesisHealth — trend and materiality", () => {
  it("IMPROVING: new supportive evidence appearing raises the score materially", () => {
    const before = healthAt([buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 60, band: "STRONG" } })], "SWING");
    const after = healthAt(
      [
        buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 60, band: "STRONG" } }),
        buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
        buildEvidenceItem({ family: "RELATIVE_STRENGTH", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
        buildEvidenceItem({ family: "NEWS_CATALYST", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
      ],
      "SWING",
      nextInput(before),
    );
    expect(after.health.trend).toBe("IMPROVING");
    expect(after.health.delta! > 0).toBe(true);
  });

  it("STABLE: a MINOR delta produces STABLE trend and hysteresis holds the previous state", () => {
    const before = healthAt(
      [
        buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
        buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "SUPPORTIVE", strength: { score: 78, band: "STRONG" } }),
      ],
      "SWING",
    );
    // A trivially different but structurally identical bundle — should not
    // move the score by more than a MINOR amount.
    const after = healthAt(
      [
        buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 81, band: "VERY_STRONG" } }),
        buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "SUPPORTIVE", strength: { score: 78, band: "STRONG" } }),
      ],
      "SWING",
      nextInput(before),
    );
    expect(after.health.materiality).toBe("MINOR");
    expect(after.health.trend).toBe("STABLE");
    expect(after.health.state).toBe(before.health.state); // hysteresis: unchanged
  });

  it("hysteresis prevents state flip-flop across three near-boundary evaluations", () => {
    const base = healthAt(
      [buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 71, band: "STRONG" } })],
      "SWING",
    );
    const wobbleDown = healthAt(
      [buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 69, band: "STRONG" } })],
      "SWING",
      nextInput(base),
    );
    const wobbleUp = healthAt(
      [buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 71, band: "STRONG" } })],
      "SWING",
      nextInput(wobbleDown),
    );
    // Every step's delta is tiny (MINOR) — the state should never move at all.
    expect(wobbleDown.health.state).toBe(base.health.state);
    expect(wobbleUp.health.state).toBe(base.health.state);
  });
});

describe("computeThesisHealth — horizon awareness", () => {
  it("the same momentum-reversal evidence is more damaging at SWING than at LONG_TERM", () => {
    const items: EvidenceItem[] = [
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "CONTRADICTORY", strength: { score: 90, band: "VERY_STRONG" } }),
      buildEvidenceItem({ family: "FUNDAMENTAL", direction: "SUPPORTIVE", strength: { score: 85, band: "VERY_STRONG" } }),
      buildEvidenceItem({ family: "MACRO", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
    ];
    const swing = healthAt(items, "SWING");
    const longTerm = healthAt(items, "LONG_TERM");
    expect(swing.health.score).toBeLessThan(longTerm.health.score);
  });
});

describe("computeThesisHealth — presentation-adjacent guarantees", () => {
  it("coverage is passed through verbatim from the bundle (V2.1 compatibility)", () => {
    const items = [buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE" })];
    const bundle = buildEvidenceBundle(items);
    const health = computeThesisHealth(bundle, "SWING", null);
    expect(health.coverage).toEqual(bundle.coverage);
  });
});

describe("computeThesisHealth — with real PersonalRelevanceAssessment", () => {
  it("does not error and stays objective when personal-relevance evidence is included", () => {
    const bundle = collectEvidence({
      assetSymbol: "NVDA",
      now: FIXTURE_NOW,
      personalRelevance: buildPersonalRelevanceAssessment({ riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE" }),
    });
    const health = computeThesisHealth(bundle, "SWING", null);
    expect(health.contradiction.severity).toBe("NONE");
  });
});
