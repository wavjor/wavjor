import { describe, expect, it } from "vitest";
import {
  appendMaterialUpdate,
  causeChangedMaterially,
  interpretThesisState,
  MAX_THESIS_MATERIAL_UPDATES,
} from "@/features/thesis-lifecycle/interpreter";
import type { ThesisInterpretationInput } from "@/features/thesis-lifecycle/interpreter";
import {
  buildCauseSnapshot,
  buildRadarEvidenceQuality,
  buildRadarSeverity,
  buildRadarSignalLinkFixture,
  buildThesisAssessment,
  buildThesisSnapshot,
  THESIS_FIXTURE_EVALUATED_AT,
} from "@/features/thesis-lifecycle/test-fixtures";

function buildInput(overrides: Partial<ThesisInterpretationInput> = {}): ThesisInterpretationInput {
  return {
    previousRadarLifecycle: null,
    newRadarLifecycle: "NEW",
    assessment: buildThesisAssessment(),
    previousThesis: null,
    ...overrides,
  };
}

/** Below `MINIMUM_EARLY_SETUP_SCORE` no matter what — zero severity, zero evidence, no cause. */
function buildNoiseAssessment() {
  return buildThesisAssessment({
    severity: buildRadarSeverity({ score: 0 }),
    evidenceQuality: buildRadarEvidenceQuality({ liveSupportingCount: 0, familyCount: 0 }),
    cause: null,
  });
}

/** Comfortably above `CONFIRMATION_THRESHOLD_SCORE` (65). */
function buildStrongAssessment() {
  return buildThesisAssessment({
    severity: buildRadarSeverity({ score: 100 }),
    evidenceQuality: buildRadarEvidenceQuality({ liveSupportingCount: 3, familyCount: 3 }),
    cause: buildCauseSnapshot({ classification: "CONFIRMED_CATALYST", confidenceScore: 90 }),
  });
}

describe("thesis-lifecycle/interpreter — interpretThesisState", () => {
  it("1. INVALIDATED radar lifecycle wins unconditionally, before anything else", () => {
    const result = interpretThesisState(
      buildInput({
        newRadarLifecycle: "INVALIDATED",
        assessment: buildStrongAssessment(),
        previousThesis: buildThesisSnapshot({ state: "CONFIRMED" }),
      }),
    );
    expect(result.state).toBe("INVALIDATED");
    expect(result.reasonCodes).toContain("thesis:invalidation-condition-met");
  });

  it("2. a fresh, evidence-clearing situation with no prior thesis becomes EARLY_SETUP", () => {
    const result = interpretThesisState(buildInput());
    expect(result.state).toBe("EARLY_SETUP");
    expect(result.reasonCodes).toContain("thesis:early-setup-created");
  });

  it("3. honest noise suppression — a random move with no real evidence never becomes a thesis", () => {
    const result = interpretThesisState(buildInput({ assessment: buildNoiseAssessment() }));
    expect(result.state).toBeNull();
    expect(result.reasonCodes).toContain("thesis:insufficient-evidence-for-early-setup");
  });

  it("4. a real prior active thesis downgrades to WEAKENING when evidence no longer clears the minimum bar", () => {
    const result = interpretThesisState(
      buildInput({
        previousRadarLifecycle: "ACTIVE",
        newRadarLifecycle: "ACTIVE",
        assessment: buildNoiseAssessment(),
        previousThesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
      }),
    );
    expect(result.state).toBe("WEAKENING");
    expect(result.reasonCodes).toContain("thesis:evidence-no-longer-sufficient");
  });

  it("5. a strong enough single jump confirms directly, even mid-STRENGTHENING", () => {
    const result = interpretThesisState(
      buildInput({
        previousRadarLifecycle: "ACTIVE",
        newRadarLifecycle: "STRENGTHENING",
        assessment: buildStrongAssessment(),
        previousThesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
      }),
    );
    expect(result.state).toBe("CONFIRMED");
    expect(result.reasonCodes).toContain("thesis:confirmation-threshold-met");
  });

  it("6. STRENGTHENING with a moderate (sub-threshold) score becomes CONFIRMING, not CONFIRMED", () => {
    const result = interpretThesisState(
      buildInput({
        previousRadarLifecycle: "ACTIVE",
        newRadarLifecycle: "STRENGTHENING",
        assessment: buildThesisAssessment(),
        previousThesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
      }),
    );
    expect(result.state).toBe("CONFIRMING");
    expect(result.reasonCodes).toContain("thesis:evidence-strengthening");
  });

  it("7. WEAKENING radar lifecycle downgrades an existing active thesis", () => {
    const result = interpretThesisState(
      buildInput({
        previousRadarLifecycle: "ACTIVE",
        newRadarLifecycle: "WEAKENING",
        assessment: buildThesisAssessment(),
        previousThesis: buildThesisSnapshot({ state: "CONFIRMED" }),
      }),
    );
    expect(result.state).toBe("WEAKENING");
    expect(result.reasonCodes).toContain("thesis:strength-decreased-materially");
  });

  it("8. a situation that never reached EARLY_SETUP can never be reported as WEAKENING", () => {
    const result = interpretThesisState(
      buildInput({
        previousRadarLifecycle: null,
        newRadarLifecycle: "WEAKENING",
        assessment: buildThesisAssessment(),
        previousThesis: null,
      }),
    );
    expect(result.state).not.toBe("WEAKENING");
  });

  it("9. an existing CONFIRMING thesis carries forward while sub-threshold and not materially strengthening/weakening", () => {
    const result = interpretThesisState(
      buildInput({
        previousRadarLifecycle: "ACTIVE",
        newRadarLifecycle: "ACTIVE",
        assessment: buildThesisAssessment(),
        previousThesis: buildThesisSnapshot({ state: "CONFIRMING" }),
      }),
    );
    expect(result.state).toBe("CONFIRMING");
  });

  it("10. an existing EARLY_SETUP thesis remains EARLY_SETUP on an unremarkable ACTIVE refresh", () => {
    const result = interpretThesisState(
      buildInput({
        previousRadarLifecycle: "ACTIVE",
        newRadarLifecycle: "ACTIVE",
        assessment: buildThesisAssessment(),
        previousThesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
      }),
    );
    expect(result.state).toBe("EARLY_SETUP");
    expect(result.reasonCodes).toContain("thesis:remains-early-setup");
  });

  it("11. Signal reaching CLOSED resolves a real prior active thesis", () => {
    const result = interpretThesisState(
      buildInput({
        previousRadarLifecycle: "ACTIVE",
        newRadarLifecycle: "ACTIVE",
        assessment: buildThesisAssessment({
          signalLink: buildRadarSignalLinkFixture({ lifecycle: "CLOSED" }),
        }),
        previousThesis: buildThesisSnapshot({ state: "CONFIRMED" }),
      }),
    );
    expect(result.state).toBe("RESOLVED");
    expect(result.reasonCodes).toContain("thesis:resolved-signal-closed");
  });

  it("12. Signal CLOSED without a real prior active thesis does NOT resolve — nothing was ever established", () => {
    const result = interpretThesisState(
      buildInput({
        assessment: buildThesisAssessment({
          signalLink: buildRadarSignalLinkFixture({ lifecycle: "CLOSED" }),
        }),
        previousThesis: null,
      }),
    );
    expect(result.state).not.toBe("RESOLVED");
  });

  it("13. a dormant INVALIDATED thesis never silently reactivates from time passing alone", () => {
    const result = interpretThesisState(
      buildInput({
        previousRadarLifecycle: "INVALIDATED",
        newRadarLifecycle: "ACTIVE",
        assessment: buildStrongAssessment(),
        previousThesis: buildThesisSnapshot({ state: "INVALIDATED" }),
      }),
    );
    expect(result.state).toBe("INVALIDATED");
    expect(result.reasonCodes).toContain("thesis:remains-dormant");
  });

  it("14. a dormant RESOLVED thesis also never silently reactivates", () => {
    const result = interpretThesisState(
      buildInput({
        previousRadarLifecycle: "RESOLVED",
        newRadarLifecycle: "ACTIVE",
        assessment: buildStrongAssessment(),
        previousThesis: buildThesisSnapshot({ state: "RESOLVED" }),
      }),
    );
    expect(result.state).toBe("RESOLVED");
    expect(result.reasonCodes).toContain("thesis:remains-dormant");
  });

  it("15. a genuine Radar-level reopen (dormant -> NEW) reopens the thesis layer too", () => {
    const result = interpretThesisState(
      buildInput({
        previousRadarLifecycle: "INVALIDATED",
        newRadarLifecycle: "NEW",
        assessment: buildThesisAssessment(),
        previousThesis: buildThesisSnapshot({ state: "INVALIDATED" }),
      }),
    );
    expect(result.state).not.toBe("INVALIDATED");
    expect(result.reasonCodes).toContain("thesis:reopened");
  });

  it("16. a reopen can confirm directly when the reopening evidence is already strong", () => {
    const result = interpretThesisState(
      buildInput({
        previousRadarLifecycle: "INVALIDATED",
        newRadarLifecycle: "NEW",
        assessment: buildStrongAssessment(),
        previousThesis: buildThesisSnapshot({ state: "INVALIDATED" }),
      }),
    );
    expect(result.state).toBe("CONFIRMED");
    expect(result.reasonCodes).toContain("thesis:reopened");
  });

  it("17. confirmationScore is always returned, even for a null (noise) state", () => {
    const result = interpretThesisState(buildInput({ assessment: buildNoiseAssessment() }));
    expect(typeof result.confirmationScore).toBe("number");
  });
});

describe("thesis-lifecycle/interpreter — causeChangedMaterially", () => {
  it("18. null vs null is not material", () => {
    expect(causeChangedMaterially(null, null)).toBe(false);
  });

  it("19. null vs a real cause is material", () => {
    expect(causeChangedMaterially(null, buildCauseSnapshot())).toBe(true);
  });

  it("20. a real cause disappearing (cause vs null) is material", () => {
    expect(causeChangedMaterially(buildCauseSnapshot(), null)).toBe(true);
  });

  it("21. a small confidence wobble within the same classification is NOT material", () => {
    const previous = buildCauseSnapshot({ classification: "LIKELY_DRIVER", confidenceScore: 70 });
    const current = buildCauseSnapshot({ classification: "LIKELY_DRIVER", confidenceScore: 78 });
    expect(causeChangedMaterially(previous, current)).toBe(false);
  });

  it("22. a confidence swing of at least 15 points within the same classification IS material", () => {
    const previous = buildCauseSnapshot({ classification: "LIKELY_DRIVER", confidenceScore: 70 });
    const current = buildCauseSnapshot({ classification: "LIKELY_DRIVER", confidenceScore: 85 });
    expect(causeChangedMaterially(previous, current)).toBe(true);
  });

  it("23. a classification change is material regardless of confidence", () => {
    const previous = buildCauseSnapshot({ classification: "CAUSE_UNKNOWN", confidenceScore: 10 });
    const current = buildCauseSnapshot({
      classification: "CONTRIBUTING_FACTORS",
      confidenceScore: 12,
    });
    expect(causeChangedMaterially(previous, current)).toBe(true);
  });
});

describe("thesis-lifecycle/interpreter — appendMaterialUpdate", () => {
  it("24. appends a bounded record and refreshes cause/confirmationScore without touching state/sinceAt", () => {
    const previous = buildThesisSnapshot({
      state: "CONFIRMED",
      sinceAt: "2026-08-01T00:00:00.000Z",
    });
    const newCause = buildCauseSnapshot({ classification: "CONFIRMED_CATALYST" });
    const updated = appendMaterialUpdate(previous, THESIS_FIXTURE_EVALUATED_AT, newCause, 80);

    expect(updated.state).toBe("CONFIRMED");
    expect(updated.sinceAt).toBe("2026-08-01T00:00:00.000Z");
    expect(updated.cause).toEqual(newCause);
    expect(updated.confirmationScore).toBe(80);
    expect(updated.materialUpdates).toHaveLength(1);
    expect(updated.materialUpdates[0].occurredAt).toBe(THESIS_FIXTURE_EVALUATED_AT);
    expect(updated.materialUpdates[0].previousConfirmationScore).toBe(previous.confirmationScore);
    expect(updated.materialUpdates[0].newConfirmationScore).toBe(80);
  });

  it("25. materialUpdates is bounded — the oldest entry is dropped once the cap is exceeded", () => {
    let snapshot = buildThesisSnapshot({ materialUpdates: [] });
    for (let i = 0; i < MAX_THESIS_MATERIAL_UPDATES; i++) {
      snapshot = appendMaterialUpdate(
        snapshot,
        `2026-08-0${i + 1}T00:00:00.000Z`,
        buildCauseSnapshot(),
        50 + i,
      );
    }
    expect(snapshot.materialUpdates).toHaveLength(MAX_THESIS_MATERIAL_UPDATES);
    expect(snapshot.materialUpdates[0].occurredAt).toBe("2026-08-01T00:00:00.000Z");

    const overflowed = appendMaterialUpdate(
      snapshot,
      "2026-08-09T00:00:00.000Z",
      buildCauseSnapshot(),
      99,
    );
    expect(overflowed.materialUpdates).toHaveLength(MAX_THESIS_MATERIAL_UPDATES);
    expect(overflowed.materialUpdates[0].occurredAt).toBe("2026-08-02T00:00:00.000Z");
    expect(overflowed.materialUpdates.at(-1)?.occurredAt).toBe("2026-08-09T00:00:00.000Z");
  });
});
