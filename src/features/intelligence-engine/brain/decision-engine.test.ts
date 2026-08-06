import { describe, expect, it } from "vitest";
import {
  buildDecisions,
  buildDecisionsForFinding,
} from "@/features/intelligence-engine/brain/decision-engine";
import { buildReasoningRequest } from "@/features/intelligence-engine/brain/reasoning-hook";
import { buildResearchRequest } from "@/features/intelligence-engine/brain/research-hook";
import { buildConflictFinding } from "@/features/intelligence-engine/brain/shared";
import {
  buildSignal,
  storiesFromSignals,
} from "@/features/intelligence-engine/brain/test-fixtures";
import type { RankedFinding } from "@/features/intelligence-engine/brain/types";

describe("buildDecisionsForFinding", () => {
  it("emits only SUPPRESS for a suppressed entry", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const [story] = storiesFromSignals([a]);
    const entry: RankedFinding = {
      id: story.id,
      kind: "story",
      finding: story,
      importance: 50,
      suppressed: true,
    };
    const decisions = buildDecisionsForFinding(
      entry,
      buildReasoningRequest(entry),
      buildResearchRequest(entry),
    );
    expect(decisions).toHaveLength(1);
    expect(decisions[0].action).toBe("SUPPRESS");
    expect(decisions[0].userInterruptionLevel).toBe("SILENT");
  });

  it("emits only STORE_AS_CONTEXT for a LOW-priority-band finding", () => {
    const a = buildSignal({
      evaluator: "concentration",
      confidence: 65,
      personalImpact: 50,
      strength: "MODERATE",
      novelty: 50,
    });
    const [story] = storiesFromSignals([a]);
    expect(story.priorityBand).toBe("LOW");
    const entry: RankedFinding = {
      id: story.id,
      kind: "story",
      finding: story,
      importance: story.priority,
      suppressed: false,
    };
    const decisions = buildDecisionsForFinding(
      entry,
      buildReasoningRequest(entry),
      buildResearchRequest(entry),
    );
    expect(decisions).toHaveLength(1);
    expect(decisions[0].action).toBe("STORE_AS_CONTEXT");
  });

  it("shows a HIGH-band, high-confidence, symbol-specific finding on the dashboard with an alert/watch/notify suggestion", () => {
    const a = buildSignal({
      evaluator: "single-position-risk",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
      confidence: 95,
      personalImpact: 95,
      strength: "VERY_STRONG",
      novelty: 90,
    });
    const [story] = storiesFromSignals([a]);
    expect(story.priorityBand).toBe("HIGH");
    const entry: RankedFinding = {
      id: story.id,
      kind: "story",
      finding: story,
      importance: story.priority,
      suppressed: false,
    };
    const decisions = buildDecisionsForFinding(
      entry,
      buildReasoningRequest(entry),
      buildResearchRequest(entry),
    );
    const actions = decisions.map((decision) => decision.action);
    expect(actions).toContain("SHOW_ON_DASHBOARD");
    expect(actions).toContain("CREATE_ALERT_CANDIDATE");
    expect(actions).toContain("ADD_TO_WATCHING");
    expect(actions).toContain("NOTIFY_USER");
    const notify = decisions.find((decision) => decision.action === "NOTIFY_USER")!;
    expect(notify.userInterruptionLevel).toBe("URGENT");
    // CREATE_ALERT_CANDIDATE is a suggestion only — never claims to write anything.
    const alertDecision = decisions.find(
      (decision) => decision.action === "CREATE_ALERT_CANDIDATE",
    )!;
    expect(alertDecision.requiredCapabilities).toContain("alerts");
  });

  it("requests next consideration for a conflict finding", () => {
    const a = buildSignal({
      evaluator: "performance-driver",
      direction: "positive",
      confidence: 95,
      personalImpact: 90,
    });
    const b = buildSignal({
      evaluator: "single-position-risk",
      direction: "negative",
      confidence: 90,
      personalImpact: 90,
    });
    const conflict = buildConflictFinding({
      conflictKind: "performance-vs-risk",
      a,
      b,
      entity: a.entity,
      headline: "h",
      summary: "s",
    });
    const entry: RankedFinding = {
      id: conflict.id,
      kind: "conflict",
      finding: conflict,
      importance: 95,
      suppressed: false,
    };
    const decisions = buildDecisionsForFinding(
      entry,
      buildReasoningRequest(entry),
      buildResearchRequest(entry),
    );
    expect(decisions.map((decision) => decision.action)).toContain("REQUEST_NEXT_CONSIDERATION");
  });
});

describe("buildDecisions", () => {
  it("skips an entry missing from the reasoning/research maps rather than throwing", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const [story] = storiesFromSignals([a]);
    const entry: RankedFinding = {
      id: story.id,
      kind: "story",
      finding: story,
      importance: 50,
      suppressed: false,
    };
    expect(buildDecisions([entry], new Map(), new Map())).toEqual([]);
  });

  it("flat-maps decisions across multiple ranked entries, each traceable to its own findingId", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const [story] = storiesFromSignals([a]);
    const entry: RankedFinding = {
      id: story.id,
      kind: "story",
      finding: story,
      importance: story.priority,
      suppressed: false,
    };
    const reasoningMap = new Map([[entry.id, buildReasoningRequest(entry)]]);
    const researchMap = new Map([[entry.id, buildResearchRequest(entry)]]);
    const decisions = buildDecisions([entry], reasoningMap, researchMap);
    expect(decisions.length).toBeGreaterThan(0);
    expect(decisions.every((decision) => decision.findingId === entry.id)).toBe(true);
  });
});
