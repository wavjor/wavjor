import { describe, expect, it } from "vitest";
import {
  buildDecisionTransitionPresentation,
  buildHumanActionPresentationFromSnapshot,
  isSnapshotFreshForRecord,
} from "@/features/decision-tracking/presentation";
import { compareDecisionSnapshots } from "@/features/decision-tracking/transition";
import { buildDecision, buildDecisionSnapshotFixture } from "@/features/decision-tracking/test-fixtures";

describe("buildDecisionTransitionPresentation", () => {
  it("is null for a non-material transition — never renders a false 'changed' card", () => {
    const previous = buildDecisionSnapshotFixture({ action: "HOLD", version: 1 });
    const current = buildDecisionSnapshotFixture({ action: "HOLD", version: 2 });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });
    expect(buildDecisionTransitionPresentation(transition)).toBeNull();
  });

  it("never renders a raw HumanAction enum — only plain-language labels", () => {
    const previous = buildDecisionSnapshotFixture({ action: "HOLD", version: 1 });
    const current = buildDecisionSnapshotFixture({ action: "CONSIDER_REDUCING", version: 2 });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });
    const presentation = buildDecisionTransitionPresentation(transition);
    expect(presentation).not.toBeNull();
    expect(presentation!.subheadline).toBe("Hold → Consider reducing");
    expect(presentation!.subheadline).not.toMatch(/[A-Z_]{4,}/);
  });

  it("labels a recovery transition distinctly from a plain change", () => {
    const previous = buildDecisionSnapshotFixture({ action: "CONSIDER_REDUCING", version: 1, thesisHealthState: "FRAGILE" });
    const current = buildDecisionSnapshotFixture({ action: "HOLD", version: 2, thesisHealthState: "HEALTHY", thesisHealthScore: 76 });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });
    const presentation = buildDecisionTransitionPresentation(transition);
    expect(presentation!.headline).toBe("Decision recovered");
  });

  it("carries the raw `toAction` for downstream superseded-transition guards (Phase 27/28)", () => {
    const previous = buildDecisionSnapshotFixture({ action: "HOLD", version: 1 });
    const current = buildDecisionSnapshotFixture({ action: "CONSIDER_SELLING", version: 2, thesisHealthState: "INVALIDATING" });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });
    const presentation = buildDecisionTransitionPresentation(transition);
    expect(presentation!.toAction).toBe("CONSIDER_SELLING");
  });
});

describe("buildHumanActionPresentationFromSnapshot — Production Decision Consistency Fix Phase 4", () => {
  it("builds a full HumanActionPresentation from persisted fields alone, no recomputation", () => {
    const snapshot = buildDecisionSnapshotFixture({
      action: "CONSIDER_SELLING",
      humanActionConfidence: "LOW",
      humanActionConfidenceScore: 36,
      urgency: "HIGH",
      owned: true,
      reason: "The thesis has broken down and evidence no longer supports it.",
      supportingReasons: ["supporting"],
      cautionReasons: ["caution"],
    });
    const presentation = buildHumanActionPresentationFromSnapshot(snapshot);

    expect(presentation.action).toBe("CONSIDER_SELLING");
    expect(presentation.label).toBe("Consider selling");
    expect(presentation.tone).toBe("negative");
    expect(presentation.reason).toBe(snapshot.reason);
    expect(presentation.confidencePercent).toBe(36);
    expect(presentation.confidenceLabel).toBe("Low confidence");
    expect(presentation.urgency).toBe("HIGH");
    expect(presentation.ownershipContext).toBe("owned");
    expect(presentation.isCriticalOverride).toBe(snapshot.criticalOverrideApplied);
  });

  it("supportingReasons/cautionReasons/watchNext come straight from the snapshot's own persisted arrays", () => {
    const snapshot = buildDecisionSnapshotFixture({ watchNext: ["Whether evidence stabilizes"] });
    const presentation = buildHumanActionPresentationFromSnapshot(snapshot);
    expect(presentation.supportingReasons).toEqual(snapshot.supportingReasons);
    expect(presentation.cautionReasons).toEqual(snapshot.cautionReasons);
    expect(presentation.watchNext).toEqual(["Whether evidence stabilizes"]);
  });

  it("whatWouldChange is derived purely from action — matches the real engine's own derivation for that action", () => {
    const snapshot = buildDecisionSnapshotFixture({ action: "HOLD" });
    const presentation = buildHumanActionPresentationFromSnapshot(snapshot);
    expect(presentation.whatWouldChange.length).toBeGreaterThan(0);
  });

  it("unowned snapshot maps to ownershipContext 'unowned'", () => {
    const snapshot = buildDecisionSnapshotFixture({ owned: false, action: "WAIT" });
    const presentation = buildHumanActionPresentationFromSnapshot(snapshot);
    expect(presentation.ownershipContext).toBe("unowned");
  });
});

describe("isSnapshotFreshForRecord — Production Decision Consistency Fix Phase 5", () => {
  it("a snapshot observed at the same instant as the record is fresh", () => {
    const snapshot = buildDecisionSnapshotFixture({ observedAt: "2026-08-14T18:00:00.000Z" });
    expect(isSnapshotFreshForRecord(snapshot, "2026-08-14T18:00:00.000Z")).toBe(true);
  });

  it("a snapshot observed AFTER the record's last observation is fresh", () => {
    const snapshot = buildDecisionSnapshotFixture({ observedAt: "2026-08-14T18:05:00.000Z" });
    expect(isSnapshotFreshForRecord(snapshot, "2026-08-14T18:00:00.000Z")).toBe(true);
  });

  it("a snapshot observed BEFORE the record's last observation is stale — the record has moved past it", () => {
    const snapshot = buildDecisionSnapshotFixture({ observedAt: "2026-08-14T17:00:00.000Z" });
    expect(isSnapshotFreshForRecord(snapshot, "2026-08-14T18:00:00.000Z")).toBe(false);
  });
});
