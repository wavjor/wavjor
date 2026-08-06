import { describe, expect, it } from "vitest";
import { buildAiReadyFinding } from "@/features/intelligence-engine/brain/ai-context-builder";
import {
  buildSignal,
  storiesFromSignals,
} from "@/features/intelligence-engine/brain/test-fixtures";
import type { RankedFinding } from "@/features/intelligence-engine/brain/types";

describe("buildAiReadyFinding", () => {
  it("copies headline/confidence/priorityBand/kind from the wrapped finding", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const [story] = storiesFromSignals([a]);
    const entry: RankedFinding = {
      id: story.id,
      kind: "story",
      finding: story,
      importance: story.priority,
      suppressed: false,
    };
    const ready = buildAiReadyFinding(entry);
    expect(ready.headline).toBe(story.headline);
    expect(ready.confidence).toBe(story.confidence);
    expect(ready.priorityBand).toBe(story.priorityBand);
    expect(ready.kind).toBe("story");
  });

  it("dedupes evidence items sharing the same metric/value/source", () => {
    const dupEvidence = { metric: "M", value: "1", unit: null, source: "S", timeframe: null };
    const a = buildSignal({
      evaluator: "concentration",
      evidence: [dupEvidence, { ...dupEvidence }],
    });
    const [story] = storiesFromSignals([a]);
    const entry: RankedFinding = {
      id: story.id,
      kind: "story",
      finding: story,
      importance: 50,
      suppressed: false,
    };
    const ready = buildAiReadyFinding(entry);
    expect(ready.evidence).toHaveLength(1);
  });

  it("caps evidence at 6 items even when the finding accumulated more", () => {
    const manyEvidence = Array.from({ length: 10 }, (_, index) => ({
      metric: `M${index}`,
      value: String(index),
      unit: null,
      source: "S",
      timeframe: null,
    }));
    const a = buildSignal({ evaluator: "concentration", evidence: manyEvidence });
    const [story] = storiesFromSignals([a]);
    const entry: RankedFinding = {
      id: story.id,
      kind: "story",
      finding: story,
      importance: 50,
      suppressed: false,
    };
    const ready = buildAiReadyFinding(entry);
    expect(ready.evidence).toHaveLength(6);
  });

  it("truncates an overlong summary to 800 characters", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const [rawStory] = storiesFromSignals([a]);
    const story = { ...rawStory, summary: "y".repeat(1000) };
    const entry: RankedFinding = {
      id: story.id,
      kind: "story",
      finding: story,
      importance: 50,
      suppressed: false,
    };
    const ready = buildAiReadyFinding(entry);
    expect(ready.summary).toHaveLength(800);
  });

  it("never leaks the full evidence graph or unrelated fields — only the documented shape", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const [story] = storiesFromSignals([a]);
    const entry: RankedFinding = {
      id: story.id,
      kind: "story",
      finding: story,
      importance: 50,
      suppressed: false,
    };
    const ready = buildAiReadyFinding(entry);
    expect(Object.keys(ready).sort()).toEqual(
      ["confidence", "evidence", "headline", "kind", "priorityBand", "summary"].sort(),
    );
  });
});
