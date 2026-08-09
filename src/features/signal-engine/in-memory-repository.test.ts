import { beforeEach, describe, expect, it } from "vitest";
import { createInMemorySignalRepository } from "@/features/signal-engine/in-memory-repository";
import { evaluateSignalEngine } from "@/features/signal-engine/lifecycle";
import { buildEngineInput } from "@/features/signal-engine/test-fixtures";
import type { SignalRepository } from "@/features/signal-engine/in-memory-repository";
import type { SignalHistoryEvent, SignalRecord } from "@/features/signal-engine/types";

const USER = "user-1";

function makeRecordAndEvent(): { record: SignalRecord; event: SignalHistoryEvent } {
  const { records, historyEvents } = evaluateSignalEngine(buildEngineInput(), []);
  return { record: records[0], event: historyEvents[0] };
}

describe("in-memory signal repository", () => {
  let repository: SignalRepository;

  beforeEach(() => {
    repository = createInMemorySignalRepository();
  });

  it("round-trips current state and upserts (one row per user+signal)", async () => {
    const { record } = makeRecordAndEvent();
    await repository.saveSignalState(USER, record);
    await repository.saveSignalState(USER, { ...record, lifecycle: "ACTIVE" });

    const states = await repository.listSignalStates(USER);
    expect(states).toHaveLength(1);
    expect(states[0].lifecycle).toBe("ACTIVE");
    expect(await repository.getSignalState(USER, record.signalId)).not.toBeNull();
    // Scoped per user.
    expect(await repository.listSignalStates("someone-else")).toEqual([]);
  });

  it("history is append-only: a duplicate eventId is rejected, the original untouched", async () => {
    const { event } = makeRecordAndEvent();
    await repository.appendHistoryEvents(USER, [event]);
    await expect(
      repository.appendHistoryEvents(USER, [{ ...event, reasonCodes: ["attempted-rewrite"] }]),
    ).rejects.toThrow(/append-only/);

    const stored = await repository.listHistoryEvents(USER, event.signalId);
    expect(stored).toHaveLength(1);
    expect(stored[0].reasonCodes).not.toContain("attempted-rewrite");
  });

  it("mutating returned objects never affects stored state (immutability)", async () => {
    const { record, event } = makeRecordAndEvent();
    await repository.saveSignalState(USER, record);
    await repository.appendHistoryEvents(USER, [event]);

    const fetchedRecord = await repository.getSignalState(USER, record.signalId);
    fetchedRecord!.lifecycle = "CLOSED";
    fetchedRecord!.direction = "NEGATIVE";
    const fetchedEvents = await repository.listHistoryEvents(USER, event.signalId);
    fetchedEvents[0].reasonCodes.push("mutation-attempt");

    expect((await repository.getSignalState(USER, record.signalId))!.lifecycle).toBe(
      record.lifecycle,
    );
    const reFetched = await repository.listHistoryEvents(USER, event.signalId);
    expect(reFetched[0].reasonCodes).not.toContain("mutation-attempt");
  });

  it("preserves append order for history events", async () => {
    const { event } = makeRecordAndEvent();
    const second = { ...event, eventId: `${event.signalId}:h:1` };
    const third = { ...event, eventId: `${event.signalId}:h:2` };
    await repository.appendHistoryEvents(USER, [event, second]);
    await repository.appendHistoryEvents(USER, [third]);
    const stored = await repository.listHistoryEvents(USER, event.signalId);
    expect(stored.map((entry) => entry.eventId)).toEqual([
      `${event.signalId}:h:0`,
      `${event.signalId}:h:1`,
      `${event.signalId}:h:2`,
    ]);
  });
});
