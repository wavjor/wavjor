import { describe, expect, it, vi } from "vitest";
import { notifyRadarTransitions } from "@/features/radar-notifications/service";
import {
  buildRadarSituationRecordFixture,
  buildThesisSnapshot,
} from "@/features/thesis-lifecycle/test-fixtures";

describe("radar-notifications/service — notifyRadarTransitions", () => {
  it("1. writes exactly one notification per detected candidate", async () => {
    const previous = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
    });
    const current = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMING", sinceAt: "2026-08-12T00:00:00.000Z" }),
    });
    const writeNotification = vi.fn(async () => ({ created: true }));

    const result = await notifyRadarTransitions({
      userId: "user-1",
      transitions: [{ previous, current }],
      writeNotification,
    });

    expect(writeNotification).toHaveBeenCalledTimes(1);
    expect(result.candidateCount).toBe(1);
    expect(result.createdCount).toBe(1);
    expect(result.skippedCount).toBe(0);
  });

  it("2. a duplicate write (dedup gate already satisfied at the DB boundary) counts as skipped, not an error", async () => {
    const previous = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
    });
    const current = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMING" }),
    });
    const writeNotification = vi.fn(async () => ({ created: false }));

    const result = await notifyRadarTransitions({
      userId: "user-1",
      transitions: [{ previous, current }],
      writeNotification,
    });

    expect(result.createdCount).toBe(0);
    expect(result.skippedCount).toBe(1);
  });

  it("3. no meaningful transitions -> no writes attempted at all", async () => {
    const previous = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
    });
    const current = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
    });
    const writeNotification = vi.fn(async () => ({ created: true }));

    const result = await notifyRadarTransitions({
      userId: "user-1",
      transitions: [{ previous, current }],
      writeNotification,
    });

    expect(writeNotification).not.toHaveBeenCalled();
    expect(result.candidateCount).toBe(0);
  });

  it("4. multiple situations in one run are each detected independently", async () => {
    const a = {
      previous: buildRadarSituationRecordFixture({
        radarSituationId: "radar:asset:AAA",
        thesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
      }),
      current: buildRadarSituationRecordFixture({
        radarSituationId: "radar:asset:AAA",
        thesis: buildThesisSnapshot({ state: "CONFIRMING" }),
      }),
    };
    const b = {
      previous: buildRadarSituationRecordFixture({
        radarSituationId: "radar:asset:BBB",
        thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
      }),
      current: buildRadarSituationRecordFixture({
        radarSituationId: "radar:asset:BBB",
        thesis: buildThesisSnapshot({ state: "WEAKENING" }),
      }),
    };
    const writeNotification = vi.fn(async () => ({ created: true }));

    const result = await notifyRadarTransitions({
      userId: "user-1",
      transitions: [a, b],
      writeNotification,
    });

    expect(result.candidateCount).toBe(2);
    expect(writeNotification).toHaveBeenCalledTimes(2);
  });
});
