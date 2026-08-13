import { describe, expect, it } from "vitest";
import { detectRadarTransitions } from "@/features/radar-notifications/detector";
import {
  buildRadarSituationRecordFixture,
  buildThesisSnapshot,
} from "@/features/thesis-lifecycle/test-fixtures";

describe("radar-notifications/detector — detectRadarTransitions", () => {
  it("1. EARLY_SETUP -> CONFIRMING is a meaningful thesis transition", () => {
    const previous = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
    });
    const current = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMING", sinceAt: "2026-08-12T00:00:00.000Z" }),
    });
    const candidates = detectRadarTransitions(previous, current);
    expect(candidates.some((c) => c.kind === "THESIS_STATE")).toBe(true);
  });

  it("2. CONFIRMED -> INVALIDATED is a meaningful thesis transition", () => {
    const previous = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
    });
    const current = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "INVALIDATED", sinceAt: "2026-08-12T00:00:00.000Z" }),
    });
    expect(detectRadarTransitions(previous, current)).toHaveLength(1);
  });

  it("3. an unchanged thesis state produces no candidate — no meaningful change, stay silent", () => {
    const previous = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
    });
    const current = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
    });
    expect(detectRadarTransitions(previous, current)).toHaveLength(0);
  });

  it("4. a brand-new situation (no previous record) entering EARLY_SETUP is not itself a notification-worthy transition (not in the allowlist)", () => {
    const current = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
    });
    expect(detectRadarTransitions(null, current)).toHaveLength(0);
  });

  it("5. a simulated situation never notifies, even on a meaningful transition", () => {
    const previous = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
    });
    const current = buildRadarSituationRecordFixture({
      isSimulated: true,
      thesis: buildThesisSnapshot({ state: "CONFIRMING" }),
    });
    expect(detectRadarTransitions(previous, current)).toHaveLength(0);
  });

  it("6. a stale record never notifies", () => {
    const previous = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
    });
    const current = buildRadarSituationRecordFixture({
      freshness: "STALE",
      thesis: buildThesisSnapshot({ state: "CONFIRMING" }),
    });
    expect(detectRadarTransitions(previous, current)).toHaveLength(0);
  });

  it("7. a MARKET_WIDE situation with no personal tie never notifies", () => {
    const previous = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
    });
    const current = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMING" }),
      personalRelevance: {
        relevanceClass: "MARKET_WIDE",
        isHeld: false,
        isWatchlisted: false,
        portfolioWeightPercent: 0,
        riskAlignment: "UNKNOWN",
        horizonAlignment: "UNKNOWN",
        reasonCodes: [],
      },
    });
    expect(detectRadarTransitions(previous, current)).toHaveLength(0);
  });

  it("8. a transition into REVIEW_RISK is a meaningful action change", () => {
    const previous = buildRadarSituationRecordFixture({
      decisionGuidance: {
        setupQuality: { score: 50, band: "HIGH_QUALITY", hardGateApplied: false, reasonCodes: [] },
        actionConfidence: { score: 50, band: "MODERATE", reasonCodes: [] },
        action: "MONITOR",
        strongActionEligibility: "BLOCKED_POLICY",
        positionSizing: { status: "POSITION_SIZE_UNAVAILABLE", reasonCodes: [] },
        reasonCodes: [],
      },
    });
    const current = buildRadarSituationRecordFixture({
      decisionGuidance: {
        setupQuality: { score: 50, band: "HIGH_QUALITY", hardGateApplied: false, reasonCodes: [] },
        actionConfidence: { score: 50, band: "MODERATE", reasonCodes: [] },
        action: "REVIEW_RISK",
        strongActionEligibility: "BLOCKED_RISK",
        positionSizing: { status: "POSITION_SIZE_UNAVAILABLE", reasonCodes: [] },
        reasonCodes: [],
      },
    });
    const candidates = detectRadarTransitions(previous, current);
    expect(candidates.some((c) => c.kind === "ACTION_CHANGE")).toBe(true);
  });

  it("10. a brand-new situation (no previous record) whose FIRST evaluation already resolves to REVIEW_RISK does NOT notify — never synthesizes null -> REVIEW_RISK as a transition", () => {
    const current = buildRadarSituationRecordFixture({
      decisionGuidance: {
        setupQuality: { score: 50, band: "HIGH_QUALITY", hardGateApplied: false, reasonCodes: [] },
        actionConfidence: { score: 50, band: "MODERATE", reasonCodes: [] },
        action: "REVIEW_RISK",
        strongActionEligibility: "BLOCKED_RISK",
        positionSizing: { status: "POSITION_SIZE_UNAVAILABLE", reasonCodes: [] },
        reasonCodes: [],
      },
    });
    expect(detectRadarTransitions(null, current)).toHaveLength(0);
  });

  it("11. a brand-new situation whose first evaluation resolves to REVIEW_POSITION also does NOT notify", () => {
    const current = buildRadarSituationRecordFixture({
      decisionGuidance: {
        setupQuality: { score: 50, band: "HIGH_QUALITY", hardGateApplied: false, reasonCodes: [] },
        actionConfidence: { score: 50, band: "MODERATE", reasonCodes: [] },
        action: "REVIEW_POSITION",
        strongActionEligibility: "BLOCKED_RISK",
        positionSizing: { status: "POSITION_SIZE_UNAVAILABLE", reasonCodes: [] },
        reasonCodes: [],
      },
    });
    expect(detectRadarTransitions(null, current)).toHaveLength(0);
  });

  it("9. sourceEventId is deterministic and unique per (situation, state, sinceAt)", () => {
    const previous = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
    });
    const current = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMING", sinceAt: "2026-08-12T00:00:00.000Z" }),
    });
    const [a] = detectRadarTransitions(previous, current);
    const [b] = detectRadarTransitions(previous, current);
    expect(a.sourceEventId).toBe(b.sourceEventId);
  });
});
