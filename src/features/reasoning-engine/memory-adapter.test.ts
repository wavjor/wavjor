import { describe, expect, it } from "vitest";
import { buildReasoningMemorySummary } from "@/features/reasoning-engine/memory-adapter";
import {
  buildCompressedMemoryContext,
  buildCompressedMemoryFact,
} from "@/features/reasoning-engine/test-fixtures";

describe("buildReasoningMemorySummary", () => {
  it("returns an empty, all-false summary for an empty CompressedMemoryContext", () => {
    const summary = buildReasoningMemorySummary(buildCompressedMemoryContext({ facts: [] }));
    expect(summary).toEqual({
      facts: [],
      recurrenceNoted: false,
      priorResearchNoted: false,
      priorDismissalNoted: false,
    });
  });

  it("bounds facts to a maximum of 5, never more", () => {
    const facts = Array.from({ length: 10 }, (_, i) =>
      buildCompressedMemoryFact({ text: `Fact ${i}` }),
    );
    const summary = buildReasoningMemorySummary(buildCompressedMemoryContext({ facts }));
    expect(summary.facts).toHaveLength(5);
    expect(summary.facts).toEqual(["Fact 0", "Fact 1", "Fact 2", "Fact 3", "Fact 4"]);
  });

  it("carries fact text verbatim, never re-worded or truncated mid-sentence", () => {
    const fact = buildCompressedMemoryFact({
      text: "This has appeared 3 times recently (worsening).",
    });
    const summary = buildReasoningMemorySummary(buildCompressedMemoryContext({ facts: [fact] }));
    expect(summary.facts).toEqual(["This has appeared 3 times recently (worsening)."]);
  });

  it("never exposes subjectKey or any field beyond the compressed fact's own text", () => {
    const fact = buildCompressedMemoryFact({
      subjectKey: "finding:secret-internal-id",
      text: "A fact.",
    });
    const summary = buildReasoningMemorySummary(buildCompressedMemoryContext({ facts: [fact] }));
    expect(JSON.stringify(summary)).not.toContain("secret-internal-id");
  });

  it("flags recurrenceNoted when a recurrence-shaped fact is present", () => {
    const fact = buildCompressedMemoryFact({
      text: "This has appeared 4 times recently (recurring).",
    });
    const summary = buildReasoningMemorySummary(buildCompressedMemoryContext({ facts: [fact] }));
    expect(summary.recurrenceNoted).toBe(true);
    expect(summary.priorResearchNoted).toBe(false);
    expect(summary.priorDismissalNoted).toBe(false);
  });

  it("flags priorResearchNoted for the exact prior-research template sentence", () => {
    const fact = buildCompressedMemoryFact({ text: "Related research already exists." });
    const summary = buildReasoningMemorySummary(buildCompressedMemoryContext({ facts: [fact] }));
    expect(summary.priorResearchNoted).toBe(true);
    expect(summary.recurrenceNoted).toBe(false);
  });

  it("flags priorDismissalNoted for the exact dismissal template sentence", () => {
    const fact = buildCompressedMemoryFact({ text: "User has previously dismissed this." });
    const summary = buildReasoningMemorySummary(buildCompressedMemoryContext({ facts: [fact] }));
    expect(summary.priorDismissalNoted).toBe(true);
  });

  it("can flag multiple markers at once from different facts", () => {
    const facts = [
      buildCompressedMemoryFact({ text: "This has appeared 2 times recently (unchanged)." }),
      buildCompressedMemoryFact({ text: "Related research already exists." }),
      buildCompressedMemoryFact({ text: "User has previously dismissed this." }),
    ];
    const summary = buildReasoningMemorySummary(buildCompressedMemoryContext({ facts }));
    expect(summary.recurrenceNoted).toBe(true);
    expect(summary.priorResearchNoted).toBe(true);
    expect(summary.priorDismissalNoted).toBe(true);
  });

  it("does not flag anything for an unrelated fact sentence", () => {
    const fact = buildCompressedMemoryFact({ text: "Some other deterministic sentence." });
    const summary = buildReasoningMemorySummary(buildCompressedMemoryContext({ facts: [fact] }));
    expect(summary.recurrenceNoted).toBe(false);
    expect(summary.priorResearchNoted).toBe(false);
    expect(summary.priorDismissalNoted).toBe(false);
  });

  it("is deterministic across repeated calls with the same input", () => {
    const context = buildCompressedMemoryContext({ facts: [buildCompressedMemoryFact()] });
    expect(buildReasoningMemorySummary(context)).toEqual(buildReasoningMemorySummary(context));
  });

  it("never mutates the input CompressedMemoryContext", () => {
    const context = buildCompressedMemoryContext({ facts: [buildCompressedMemoryFact()] });
    const snapshot = JSON.parse(JSON.stringify(context));
    Object.freeze(context.facts);
    Object.freeze(context);
    expect(() => buildReasoningMemorySummary(context)).not.toThrow();
    expect(JSON.parse(JSON.stringify(context))).toEqual(snapshot);
  });
});
