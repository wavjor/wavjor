import { beforeEach, describe, expect, it } from "vitest";
import { createInMemoryRadarRepository } from "@/features/radar-engine/in-memory-repository";
import { evaluateRadarEngine } from "@/features/radar-engine/lifecycle";
import { buildRadarInput } from "@/features/radar-engine/test-fixtures";
import type { RadarRepository } from "@/features/radar-engine/in-memory-repository";
import type { RadarHistoryEvent, RadarSituationRecord } from "@/features/radar-engine/types";

const USER = "user-1";

function makeRecordAndEvent(): { record: RadarSituationRecord; event: RadarHistoryEvent } {
  const { records, historyEvents } = evaluateRadarEngine(buildRadarInput(), []);
  return { record: records[0], event: historyEvents[0] };
}

describe("in-memory radar repository", () => {
  let repository: RadarRepository;

  beforeEach(() => {
    repository = createInMemoryRadarRepository();
  });

  it("round-trips current state and upserts (one row per user+situation)", async () => {
    const { record } = makeRecordAndEvent();
    await repository.saveSituation(USER, record);
    await repository.saveSituation(USER, { ...record, lifecycle: "ACTIVE" });

    const situations = await repository.listSituations(USER);
    expect(situations).toHaveLength(1);
    expect(situations[0].lifecycle).toBe("ACTIVE");
    expect(await repository.getSituation(USER, record.radarSituationId)).not.toBeNull();
    expect(await repository.listSituations("someone-else")).toEqual([]);
  });

  it("round-trip preserves the full state and history", async () => {
    const { record, event } = makeRecordAndEvent();
    await repository.saveSituation(USER, record);
    await repository.appendHistoryEvents(USER, [event]);
    expect(await repository.getSituation(USER, record.radarSituationId)).toEqual(record);
    expect(await repository.listHistoryEvents(USER, record.radarSituationId)).toEqual([event]);
  });

  it("history is append-only: a duplicate eventId is rejected, the original untouched", async () => {
    const { event } = makeRecordAndEvent();
    await repository.appendHistoryEvents(USER, [event]);
    await expect(
      repository.appendHistoryEvents(USER, [{ ...event, reasonCodes: ["attempted-rewrite"] }]),
    ).rejects.toThrow(/append-only/);

    const stored = await repository.listHistoryEvents(USER, event.radarSituationId);
    expect(stored).toHaveLength(1);
    expect(stored[0].reasonCodes).not.toContain("attempted-rewrite");
  });

  it("mutating returned objects never affects stored state (immutability)", async () => {
    const { record, event } = makeRecordAndEvent();
    await repository.saveSituation(USER, record);
    await repository.appendHistoryEvents(USER, [event]);

    const fetched = await repository.getSituation(USER, record.radarSituationId);
    fetched!.lifecycle = "RESOLVED";
    const fetchedEvents = await repository.listHistoryEvents(USER, event.radarSituationId);
    fetchedEvents[0].reasonCodes.push("mutation-attempt");

    expect((await repository.getSituation(USER, record.radarSituationId))!.lifecycle).toBe(
      record.lifecycle,
    );
    const reFetched = await repository.listHistoryEvents(USER, event.radarSituationId);
    expect(reFetched[0].reasonCodes).not.toContain("mutation-attempt");
  });

  it("preserves append order for history events", async () => {
    const { event } = makeRecordAndEvent();
    const second = { ...event, eventId: `${event.radarSituationId}:h:1` };
    const third = { ...event, eventId: `${event.radarSituationId}:h:2` };
    await repository.appendHistoryEvents(USER, [event, second]);
    await repository.appendHistoryEvents(USER, [third]);
    const stored = await repository.listHistoryEvents(USER, event.radarSituationId);
    expect(stored.map((entry) => entry.eventId)).toEqual([
      `${event.radarSituationId}:h:0`,
      `${event.radarSituationId}:h:1`,
      `${event.radarSituationId}:h:2`,
    ]);
  });
});
