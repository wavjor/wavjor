import { describe, expect, it } from "vitest";
import { applyThesisLifecycle } from "@/features/thesis-lifecycle/builder";
import {
  buildCauseSnapshot,
  buildRadarEvidenceQuality,
  buildRadarSeverity,
  buildRadarSituationRecordFixture,
  buildThesisSnapshot,
  THESIS_FIXTURE_EVALUATED_AT,
} from "@/features/thesis-lifecycle/test-fixtures";

/**
 * Market Intelligence V2 Phase 4 — `applyThesisLifecycle()` integration
 * tests. Exercises the ONE unified per-record pass this builder runs over
 * `evaluateRadarEngine()`'s already-decided `records` output — see
 * `builder.ts`'s own doc comment for why no second `assessRadar()` call is
 * needed for the Phase 4N material-update scenario.
 */

describe("thesis-lifecycle/builder — applyThesisLifecycle", () => {
  it("1. a brand-new situation with no previous record gets a fresh EARLY_SETUP thesis", () => {
    const record = buildRadarSituationRecordFixture({ lifecycle: "NEW" });
    const [result] = applyThesisLifecycle([record], [], THESIS_FIXTURE_EVALUATED_AT);

    expect(result.thesis?.state).toBe("EARLY_SETUP");
    expect(result.thesis?.sinceAt).toBe(THESIS_FIXTURE_EVALUATED_AT);
  });

  it("2. sinceAt is preserved across runs where the thesis state does not change", () => {
    const previous = buildRadarSituationRecordFixture({
      lifecycle: "ACTIVE",
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP", sinceAt: "2026-08-01T00:00:00.000Z" }),
    });
    const record = buildRadarSituationRecordFixture({ lifecycle: "ACTIVE" });

    const [result] = applyThesisLifecycle([record], [previous], THESIS_FIXTURE_EVALUATED_AT);

    expect(result.thesis?.state).toBe("EARLY_SETUP");
    expect(result.thesis?.sinceAt).toBe("2026-08-01T00:00:00.000Z");
  });

  it("3. sinceAt resets to this evaluation's clock on a genuine state transition", () => {
    const previous = buildRadarSituationRecordFixture({
      lifecycle: "ACTIVE",
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP", sinceAt: "2026-08-01T00:00:00.000Z" }),
    });
    const record = buildRadarSituationRecordFixture({
      lifecycle: "STRENGTHENING",
      severity: buildRadarSeverity({ score: 100 }),
      evidenceQuality: buildRadarEvidenceQuality({ liveSupportingCount: 3, familyCount: 3 }),
      cause: buildCauseSnapshot({ classification: "CONFIRMED_CATALYST", confidenceScore: 90 }),
    });

    const [result] = applyThesisLifecycle([record], [previous], THESIS_FIXTURE_EVALUATED_AT);

    expect(result.thesis?.state).toBe("CONFIRMED");
    expect(result.thesis?.sinceAt).toBe(THESIS_FIXTURE_EVALUATED_AT);
  });

  it("4. Phase 4N — a materially-changed cause with an UNCHANGED thesis state is recorded as a bounded material update, not a transition", () => {
    // Chosen so the cause classification change (CAUSE_UNKNOWN -> LIKELY_DRIVER,
    // material per `causeChangedMaterially`) still leaves the combined
    // confirmation score (64) just under CONFIRMATION_THRESHOLD_SCORE (65) —
    // a real same-state material update, not a disguised transition.
    const previousCause = buildCauseSnapshot({
      classification: "CAUSE_UNKNOWN",
      confidenceScore: 0,
    });
    const previous = buildRadarSituationRecordFixture({
      lifecycle: "ACTIVE",
      cause: previousCause,
      thesis: buildThesisSnapshot({
        state: "EARLY_SETUP",
        sinceAt: "2026-08-01T00:00:00.000Z",
        cause: previousCause,
      }),
    });
    const newCause = buildCauseSnapshot({ classification: "LIKELY_DRIVER", confidenceScore: 50 });
    // Radar's own "stable, refresh" branch always builds a NEW record object
    // (see lifecycle.ts) carrying this run's freshly-recomputed cause, even
    // when nothing about severity/relevance/evidence materially moved.
    const record = buildRadarSituationRecordFixture({ lifecycle: "ACTIVE", cause: newCause });

    const [result] = applyThesisLifecycle([record], [previous], THESIS_FIXTURE_EVALUATED_AT);

    expect(result.thesis?.state).toBe("EARLY_SETUP");
    expect(result.thesis?.sinceAt).toBe("2026-08-01T00:00:00.000Z");
    expect(result.thesis?.cause).toEqual(newCause);
    expect(result.thesis?.materialUpdates).toHaveLength(1);
    expect(result.thesis?.materialUpdates[0].previousCauseClassification).toBe("CAUSE_UNKNOWN");
    expect(result.thesis?.materialUpdates[0].newCauseClassification).toBe("LIKELY_DRIVER");
  });

  it("5. a non-material cause wobble produces no materialUpdates entry", () => {
    const previousCause = buildCauseSnapshot({
      classification: "LIKELY_DRIVER",
      confidenceScore: 70,
    });
    const previous = buildRadarSituationRecordFixture({
      lifecycle: "ACTIVE",
      cause: previousCause,
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP", cause: previousCause }),
    });
    const newCause = buildCauseSnapshot({ classification: "LIKELY_DRIVER", confidenceScore: 74 });
    const record = buildRadarSituationRecordFixture({ lifecycle: "ACTIVE", cause: newCause });

    const [result] = applyThesisLifecycle([record], [previous], THESIS_FIXTURE_EVALUATED_AT);

    expect(result.thesis?.materialUpdates).toHaveLength(0);
  });

  it("6. materialUpdates carries forward (is never reset) across an ordinary refresh with no material cause change", () => {
    const previous = buildRadarSituationRecordFixture({
      lifecycle: "ACTIVE",
      thesis: buildThesisSnapshot({
        state: "EARLY_SETUP",
        materialUpdates: [
          {
            occurredAt: "2026-08-01T00:00:00.000Z",
            reasonCodes: ["thesis:cause-updated"],
            previousCauseClassification: "CAUSE_UNKNOWN",
            newCauseClassification: "LIKELY_DRIVER",
            previousConfirmationScore: 10,
            newConfirmationScore: 40,
          },
        ],
      }),
    });
    const record = buildRadarSituationRecordFixture({ lifecycle: "ACTIVE" });

    const [result] = applyThesisLifecycle([record], [previous], THESIS_FIXTURE_EVALUATED_AT);

    expect(result.thesis?.materialUpdates).toHaveLength(1);
  });

  it("7. a genuine Radar reopen resets materialUpdates — a fresh thesis instance starts with a clean audit trail", () => {
    const previous = buildRadarSituationRecordFixture({
      lifecycle: "INVALIDATED",
      thesis: buildThesisSnapshot({
        state: "INVALIDATED",
        materialUpdates: [
          {
            occurredAt: "2026-08-01T00:00:00.000Z",
            reasonCodes: ["thesis:cause-updated"],
            previousCauseClassification: "CAUSE_UNKNOWN",
            newCauseClassification: "LIKELY_DRIVER",
            previousConfirmationScore: 10,
            newConfirmationScore: 40,
          },
        ],
      }),
    });
    const record = buildRadarSituationRecordFixture({ lifecycle: "NEW" });

    const [result] = applyThesisLifecycle([record], [previous], THESIS_FIXTURE_EVALUATED_AT);

    expect(result.thesis?.materialUpdates).toHaveLength(0);
    expect(result.thesis?.reasonCodes).toContain("thesis:reopened");
  });

  it("8. noise (evidence fails the minimum gate) attaches thesis: null rather than fabricating EARLY_SETUP", () => {
    const record = buildRadarSituationRecordFixture({
      lifecycle: "NEW",
      severity: buildRadarSeverity({ score: 0 }),
      evidenceQuality: buildRadarEvidenceQuality({ liveSupportingCount: 0, familyCount: 0 }),
      cause: null,
    });

    const [result] = applyThesisLifecycle([record], [], THESIS_FIXTURE_EVALUATED_AT);

    expect(result.thesis).toBeNull();
  });

  it("9. horizon is derived from the record's own summaryFacts window token", () => {
    const record = buildRadarSituationRecordFixture({
      lifecycle: "NEW",
      summaryFacts: ["type=ASSET_MOVE", "window=60D"],
    });

    const [result] = applyThesisLifecycle([record], [], THESIS_FIXTURE_EVALUATED_AT);

    expect(result.thesis?.horizon).toBe("MEDIUM_TERM");
  });

  it("10. a situation absent from `records` entirely (Radar decided nothing changed) is not touched by this call at all", () => {
    // applyThesisLifecycle only ever receives evaluateRadarEngine()'s
    // returned `records` subset — situations Radar left byte-identical to
    // `previous` are never passed in, so their previously-persisted thesis
    // naturally survives untouched at the caller/persistence layer.
    const result = applyThesisLifecycle(
      [],
      [buildRadarSituationRecordFixture()],
      THESIS_FIXTURE_EVALUATED_AT,
    );
    expect(result).toHaveLength(0);
  });

  it("11. multiple records in the same run are each matched to their own previous record by radarSituationId, never cross-contaminated", () => {
    const previousA = buildRadarSituationRecordFixture({
      radarSituationId: "radar:asset:AAPL",
      thesis: buildThesisSnapshot({ state: "CONFIRMED", sinceAt: "2026-01-01T00:00:00.000Z" }),
    });
    const previousB = buildRadarSituationRecordFixture({
      radarSituationId: "radar:asset:MSFT",
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP", sinceAt: "2026-02-01T00:00:00.000Z" }),
    });
    const recordA = buildRadarSituationRecordFixture({
      radarSituationId: "radar:asset:AAPL",
      lifecycle: "ACTIVE",
      // Per the interpreter's own documented design, an ACTIVE refresh's
      // thesis state directly reflects the CURRENT score ("Radar's own
      // ACTIVE state doesn't distinguish these; only the score does") — a
      // strong score is required for this record to legitimately stay
      // CONFIRMED rather than sliding back to EARLY_SETUP.
      severity: buildRadarSeverity({ score: 100 }),
      evidenceQuality: buildRadarEvidenceQuality({ liveSupportingCount: 3, familyCount: 3 }),
      cause: buildCauseSnapshot({ classification: "CONFIRMED_CATALYST", confidenceScore: 90 }),
    });
    const recordB = buildRadarSituationRecordFixture({
      radarSituationId: "radar:asset:MSFT",
      lifecycle: "ACTIVE",
    });

    const results = applyThesisLifecycle(
      [recordA, recordB],
      [previousA, previousB],
      THESIS_FIXTURE_EVALUATED_AT,
    );

    const resultA = results.find((r) => r.radarSituationId === "radar:asset:AAPL");
    const resultB = results.find((r) => r.radarSituationId === "radar:asset:MSFT");
    expect(resultA?.thesis?.state).toBe("CONFIRMED");
    expect(resultA?.thesis?.sinceAt).toBe("2026-01-01T00:00:00.000Z");
    expect(resultB?.thesis?.state).toBe("EARLY_SETUP");
    expect(resultB?.thesis?.sinceAt).toBe("2026-02-01T00:00:00.000Z");
  });

  it("12. an INVALIDATED transition always attaches a thesis, even from a fresh EARLY_SETUP", () => {
    const previous = buildRadarSituationRecordFixture({
      lifecycle: "ACTIVE",
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
    });
    const record = buildRadarSituationRecordFixture({ lifecycle: "INVALIDATED" });

    const [result] = applyThesisLifecycle([record], [previous], THESIS_FIXTURE_EVALUATED_AT);

    expect(result.thesis?.state).toBe("INVALIDATED");
  });

  it("13. does not mutate the input records or previous records in place", () => {
    const previous = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
    });
    const record = buildRadarSituationRecordFixture({ lifecycle: "ACTIVE" });
    const recordBefore = { ...record };

    applyThesisLifecycle([record], [previous], THESIS_FIXTURE_EVALUATED_AT);

    expect(record).toEqual(recordBefore);
  });

  it("14. previousState is null for a brand-new thesis (no honest prior state exists)", () => {
    const record = buildRadarSituationRecordFixture({ lifecycle: "NEW" });
    const [result] = applyThesisLifecycle([record], [], THESIS_FIXTURE_EVALUATED_AT);
    expect(result.thesis?.previousState).toBeNull();
  });

  it("15. previousState captures the real prior state on a genuine transition", () => {
    const previous = buildRadarSituationRecordFixture({
      lifecycle: "ACTIVE",
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP", sinceAt: "2026-08-01T00:00:00.000Z" }),
    });
    const record = buildRadarSituationRecordFixture({
      lifecycle: "STRENGTHENING",
      severity: buildRadarSeverity({ score: 100 }),
      evidenceQuality: buildRadarEvidenceQuality({ liveSupportingCount: 3, familyCount: 3 }),
      cause: buildCauseSnapshot({ classification: "CONFIRMED_CATALYST", confidenceScore: 90 }),
    });

    const [result] = applyThesisLifecycle([record], [previous], THESIS_FIXTURE_EVALUATED_AT);

    expect(result.thesis?.state).toBe("CONFIRMED");
    expect(result.thesis?.previousState).toBe("EARLY_SETUP");
  });

  it("16. previousState is STICKY — it survives an unchanged run rather than being cleared", () => {
    const previous = buildRadarSituationRecordFixture({
      lifecycle: "ACTIVE",
      thesis: buildThesisSnapshot({
        state: "CONFIRMING",
        sinceAt: "2026-08-05T00:00:00.000Z",
        previousState: "EARLY_SETUP",
      }),
    });
    const record = buildRadarSituationRecordFixture({ lifecycle: "ACTIVE" });

    const [result] = applyThesisLifecycle([record], [previous], THESIS_FIXTURE_EVALUATED_AT);

    expect(result.thesis?.state).toBe("CONFIRMING"); // unchanged this run
    expect(result.thesis?.previousState).toBe("EARLY_SETUP"); // still honestly reported
  });

  it("17. previousState updates again on a SECOND genuine transition (never stuck on the first one)", () => {
    const previous = buildRadarSituationRecordFixture({
      lifecycle: "ACTIVE",
      thesis: buildThesisSnapshot({
        state: "CONFIRMING",
        sinceAt: "2026-08-05T00:00:00.000Z",
        previousState: "EARLY_SETUP",
      }),
    });
    const record = buildRadarSituationRecordFixture({
      lifecycle: "STRENGTHENING",
      severity: buildRadarSeverity({ score: 100 }),
      evidenceQuality: buildRadarEvidenceQuality({ liveSupportingCount: 3, familyCount: 3 }),
      cause: buildCauseSnapshot({ classification: "CONFIRMED_CATALYST", confidenceScore: 90 }),
    });

    const [result] = applyThesisLifecycle([record], [previous], THESIS_FIXTURE_EVALUATED_AT);

    expect(result.thesis?.state).toBe("CONFIRMED");
    expect(result.thesis?.previousState).toBe("CONFIRMING"); // the state right before THIS transition
  });

  it("18. a reopened thesis starts with previousState: null — a fresh instance, not a fabricated continuation", () => {
    const previous = buildRadarSituationRecordFixture({
      lifecycle: "INVALIDATED",
      thesis: buildThesisSnapshot({ state: "INVALIDATED", previousState: "WEAKENING" }),
    });
    const record = buildRadarSituationRecordFixture({ lifecycle: "NEW" });

    const [result] = applyThesisLifecycle([record], [previous], THESIS_FIXTURE_EVALUATED_AT);

    expect(result.thesis?.reasonCodes).toContain("thesis:reopened");
    expect(result.thesis?.previousState).toBeNull();
  });

  it("19. a Phase 4N material-update-only run preserves previousState verbatim (no transition occurred)", () => {
    const previousCause = buildCauseSnapshot({
      classification: "CAUSE_UNKNOWN",
      confidenceScore: 0,
    });
    const previous = buildRadarSituationRecordFixture({
      lifecycle: "ACTIVE",
      cause: previousCause,
      thesis: buildThesisSnapshot({
        state: "EARLY_SETUP",
        sinceAt: "2026-08-01T00:00:00.000Z",
        previousState: null,
        cause: previousCause,
      }),
    });
    const newCause = buildCauseSnapshot({ classification: "LIKELY_DRIVER", confidenceScore: 50 });
    const record = buildRadarSituationRecordFixture({ lifecycle: "ACTIVE", cause: newCause });

    const [result] = applyThesisLifecycle([record], [previous], THESIS_FIXTURE_EVALUATED_AT);

    expect(result.thesis?.materialUpdates).toHaveLength(1); // confirms this hit the material-update branch
    expect(result.thesis?.previousState).toBeNull();
  });
});
