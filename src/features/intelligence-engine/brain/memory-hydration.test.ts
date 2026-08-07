import { describe, expect, it } from "vitest";
import { hydrateUserModelFromMemory } from "@/features/intelligence-engine/brain/memory-hydration";
import type { MemoryContext, MemoryContextEntry } from "@/features/memory-engine/context";
import { buildUserPrivateScope, FIXED_TIMESTAMP } from "@/features/memory-engine/test-fixtures";

function buildEntry(overrides: Partial<MemoryContextEntry> = {}): MemoryContextEntry {
  return {
    subjectKey: "crypto-alert-sensitivity",
    type: "INFERRED_PREFERENCE",
    status: "ACTIVE",
    effectiveConfidence: 60,
    lastObservedAt: FIXED_TIMESTAMP,
    relatedEntities: [],
    relatedFindingIds: [],
    payload: { type: "INFERRED_PREFERENCE", key: "riskSensitivity", value: 80, evidenceCount: 2 },
    recurrence: null,
    suppression: { level: 0, visible: true, reason: "no recurrence history" },
    ...overrides,
  };
}

function buildContext(entries: MemoryContextEntry[]): MemoryContext {
  return { scope: buildUserPrivateScope(), entries, conflicts: [], retrievedAt: FIXED_TIMESTAMP };
}

describe("hydrateUserModelFromMemory", () => {
  it("returns null when there is nothing to hydrate — preserves runBrain()'s existing identity path", () => {
    expect(hydrateUserModelFromMemory(buildContext([]), FIXED_TIMESTAMP)).toBeNull();
  });

  it("hydrates an EXPLICIT_PREFERENCE entry into statedPreferences, source: explicit, full confidence", () => {
    const entry = buildEntry({
      type: "EXPLICIT_PREFERENCE",
      payload: { type: "EXPLICIT_PREFERENCE", key: "riskSensitivity", value: 90 },
      lastObservedAt: "2026-02-01T00:00:00.000Z",
    });
    const model = hydrateUserModelFromMemory(buildContext([entry]), FIXED_TIMESTAMP);
    expect(model?.statedPreferences.riskSensitivity).toEqual({
      value: 90,
      source: "explicit",
      setAt: "2026-02-01T00:00:00.000Z",
    });
  });

  it("hydrates an INFERRED_PREFERENCE entry into inferredPreferences, carrying its own decayed confidence", () => {
    const entry = buildEntry({ effectiveConfidence: 45 });
    const model = hydrateUserModelFromMemory(buildContext([entry]), FIXED_TIMESTAMP);
    expect(model?.inferredPreferences.riskSensitivity).toEqual({
      value: 80,
      source: "inferred",
      confidence: 45,
      observedAt: FIXED_TIMESTAMP,
    });
  });

  it("skips a CONFLICTED entry — an unresolved disagreement is never guessed at", () => {
    const entry = buildEntry({ status: "CONFLICTED" });
    expect(hydrateUserModelFromMemory(buildContext([entry]), FIXED_TIMESTAMP)).toBeNull();
  });

  it("skips memory types that don't map onto a preference (e.g. RECURRENCE, DISMISSAL)", () => {
    const entry = buildEntry({
      type: "DISMISSAL",
      payload: { type: "DISMISSAL", findingId: "f1", dismissedSeverityFloor: "MEDIUM" },
    });
    expect(hydrateUserModelFromMemory(buildContext([entry]), FIXED_TIMESTAMP)).toBeNull();
  });

  it("leaves every dedicated typed field (riskSensitivity, preferredTopics, etc.) at its honest 'no data' default", () => {
    const entry = buildEntry();
    const model = hydrateUserModelFromMemory(buildContext([entry]), FIXED_TIMESTAMP);
    expect(model).toMatchObject({
      investmentHorizon: null,
      riskSensitivity: null,
      preferredTopics: [],
      ignoredTopics: [],
      notificationSensitivity: null,
      researchDepthPreference: null,
      shortTermMovementImportance: null,
      concentrationImportance: null,
    });
  });

  it("preferenceConfidence averages explicit (always 100) and inferred (decayed) confidences", () => {
    const explicit = buildEntry({
      subjectKey: "a",
      type: "EXPLICIT_PREFERENCE",
      payload: { type: "EXPLICIT_PREFERENCE", key: "topicA", value: "x" },
    });
    const inferred = buildEntry({
      subjectKey: "b",
      payload: { type: "INFERRED_PREFERENCE", key: "topicB", value: "y", evidenceCount: 1 },
      effectiveConfidence: 40,
    });
    const model = hydrateUserModelFromMemory(buildContext([explicit, inferred]), FIXED_TIMESTAMP);
    expect(model?.preferenceConfidence).toBe(70); // (100 + 40) / 2
  });

  it("lastUpdatedAt is the hydration timestamp passed in, not any individual record's own timestamp", () => {
    const entry = buildEntry({ lastObservedAt: "2020-01-01T00:00:00.000Z" });
    const model = hydrateUserModelFromMemory(buildContext([entry]), "2026-05-01T00:00:00.000Z");
    expect(model?.lastUpdatedAt).toBe("2026-05-01T00:00:00.000Z");
  });
});
