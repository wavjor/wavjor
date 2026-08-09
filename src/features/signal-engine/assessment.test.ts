import { describe, expect, it } from "vitest";
import { assessSignals } from "@/features/signal-engine/assessment";
import {
  buildEngineInput,
  buildEventSituation,
  buildSituation,
} from "@/features/signal-engine/test-fixtures";
import type { SignalEngineInput } from "@/features/signal-engine/types";

/** 96h before the fixture clock — beyond `EVIDENCE_STALE_AFTER_HOURS`. */
const STALE_OBSERVED_AT = "2026-08-05T12:00:00.000Z";
/** 48h before — inside the AGING band. */
const AGING_OBSERVED_AT = "2026-08-07T12:00:00.000Z";

const FORBIDDEN_TRADE_VOCABULARY = /"(STRONG_)?(BUY|SELL)"/;

function assessOne(input: SignalEngineInput) {
  const assessments = assessSignals(input);
  expect(assessments).toHaveLength(1);
  return assessments[0];
}

describe("direction from verified evidence", () => {
  it("strong positive verified evidence produces POSITIVE", () => {
    const signal = assessOne(
      buildEngineInput({ situations: [buildSituation(), buildEventSituation()] }),
    );
    expect(signal.direction).toBe("POSITIVE");
    expect(signal.strength.band).toBe("STRONG");
    expect(signal.compliance.actionEligible).toBe(true);
  });

  it("strong negative verified evidence produces NEGATIVE", () => {
    const signal = assessOne(
      buildEngineInput({
        situations: [
          buildSituation({ direction: "NEGATIVE" }),
          buildEventSituation({ direction: "NEGATIVE" }),
        ],
      }),
    );
    expect(signal.direction).toBe("NEGATIVE");
    expect(signal.compliance.actionEligible).toBe(true);
  });

  it("genuinely conflicting high-quality evidence produces NEUTRAL, never a forced side", () => {
    const signal = assessOne(
      buildEngineInput({
        situations: [
          buildSituation(),
          buildSituation({
            id: "fus:asset_move:asset:AAPL:movement:20D",
            subjectKey: "asset:AAPL:movement:20D",
            window: "20D",
            direction: "NEGATIVE",
          }),
        ],
      }),
    );
    expect(signal.direction).toBe("NEUTRAL");
    expect(signal.directionReasons).toContain("direction:conflicting-evidence-no-dominance");
  });

  it("inadequate evidence produces INSUFFICIENT_EVIDENCE", () => {
    const signal = assessOne(
      buildEngineInput({
        situations: [
          buildSituation({
            importance: { score: 20, band: "LOW", reasons: [] },
            confidence: { score: 40, reasons: [] },
          }),
        ],
      }),
    );
    expect(signal.direction).toBe("INSUFFICIENT_EVIDENCE");
    expect(signal.strength.band).toBe("NONE");
    expect(signal.actionDirection).toBe("INSUFFICIENT_EVIDENCE");
  });
});

describe("freshness / fail-closed", () => {
  it("stale critical evidence fails closed: no direction, STALE state, action blocked", () => {
    const signal = assessOne(
      buildEngineInput({ situations: [buildSituation({ observedAt: STALE_OBSERVED_AT })] }),
    );
    expect(signal.direction).toBe("INSUFFICIENT_EVIDENCE");
    expect(signal.freshness).toBe("STALE");
    expect(signal.actionDirection).toBe("INSUFFICIENT_EVIDENCE");
    expect(signal.compliance.actionEligible).toBe(false);
    expect(signal.evidence[0].supportStatus).toBe("EXCLUDED_STALE");
  });

  it("aging (but not stale) evidence still supports, with AGING exposed honestly", () => {
    const signal = assessOne(
      buildEngineInput({ situations: [buildSituation({ observedAt: AGING_OBSERVED_AT })] }),
    );
    expect(signal.direction).toBe("POSITIVE");
    expect(signal.freshness).toBe("AGING");
    expect(signal.compliance.actionEligible).toBe(true);
  });

  it("unavailable critical evidence fails closed", () => {
    const unavailable = assessOne(
      buildEngineInput({
        situations: [
          buildSituation({
            provenance: "UNAVAILABLE",
            evidence: [],
            supportingFactIds: [],
          }),
        ],
      }),
    );
    expect(unavailable.direction).toBe("INSUFFICIENT_EVIDENCE");
    expect(unavailable.compliance.actionEligible).toBe(false);

    // No situations at all → no fabricated signals.
    expect(assessSignals(buildEngineInput({ situations: [] }))).toEqual([]);
  });

  it("a mock/sample event alone can never produce a live actionable signal", () => {
    const signal = assessOne(
      buildEngineInput({
        situations: [
          buildEventSituation({
            isSimulated: true,
            provenance: "MOCK",
            evidence: [
              {
                refId: "evt:mock",
                family: "event",
                association: "CONFIRMED_RELATIONSHIP",
                direction: "POSITIVE",
                summaryKey: "event:mock",
                isSimulated: true,
                provenance: "MOCK",
              },
            ],
          }),
        ],
      }),
    );
    expect(signal.direction).toBe("INSUFFICIENT_EVIDENCE");
    expect(signal.actionDirection).toBe("INSUFFICIENT_EVIDENCE");
    expect(signal.isSimulated).toBe(true);
    expect(signal.provenance).toBe("MOCK");
    expect(signal.compliance.actionEligible).toBe(false);
    expect(signal.compliance.reasons).toContain("compliance:simulated-evidence-only");
  });

  it("mixed live + simulated: provenance preserved per item, simulated upgrades nothing", () => {
    const liveOnly = assessOne(buildEngineInput({ situations: [buildSituation()] }));
    const mixed = assessOne(
      buildEngineInput({
        situations: [
          buildSituation(),
          buildEventSituation({ isSimulated: true, provenance: "MOCK" }),
        ],
      }),
    );

    expect(mixed.direction).toBe("POSITIVE");
    // The simulated situation is represented but contributes nothing.
    expect(mixed.strength.score).toBe(liveOnly.strength.score);
    const mockRef = mixed.evidence.find((ref) => ref.provenance === "MOCK");
    expect(mockRef).toBeDefined();
    expect(mockRef?.supportStatus).toBe("EXCLUDED_PROVENANCE");
    expect(mockRef?.isSimulated).toBe(true);
    // Signal-level trust reflects the live core.
    expect(mixed.provenance).toBe("LIVE");
    expect(mixed.isSimulated).toBe(false);
  });

  it("freshness and provenance are preserved end-to-end from situation to evidence ref", () => {
    const situation = buildSituation({ observedAt: AGING_OBSERVED_AT });
    const signal = assessOne(buildEngineInput({ situations: [situation] }));
    expect(signal.evidence[0].observedAt).toBe(situation.observedAt);
    expect(signal.evidence[0].effectiveAt).toBe(situation.effectiveAt);
    expect(signal.evidence[0].provenance).toBe(situation.provenance);
    expect(signal.evidence[0].isSimulated).toBe(situation.isSimulated);
  });
});

describe("determinism and boundaries", () => {
  it("same inputs produce identical output", () => {
    const input = buildEngineInput({
      situations: [buildSituation(), buildEventSituation()],
      holdings: [{ symbol: "AAPL", weightPercent: 10 }],
    });
    expect(assessSignals(input)).toEqual(assessSignals(input));
  });

  it("evidence ordering is deterministic regardless of input order", () => {
    const a = buildSituation();
    const b = buildEventSituation();
    const first = assessOne(buildEngineInput({ situations: [a, b] }));
    const second = assessOne(buildEngineInput({ situations: [b, a] }));
    expect(first).toEqual(second);
  });

  it("emits no BUY/SELL vocabulary anywhere, in any scenario", () => {
    const scenarios: SignalEngineInput[] = [
      buildEngineInput({ situations: [buildSituation(), buildEventSituation()] }),
      buildEngineInput({
        situations: [buildSituation({ direction: "NEGATIVE" })],
        holdings: [{ symbol: "AAPL", weightPercent: 30 }],
      }),
      buildEngineInput({ situations: [buildSituation({ observedAt: STALE_OBSERVED_AT })] }),
    ];
    for (const input of scenarios) {
      for (const signal of assessSignals(input)) {
        expect(JSON.stringify(signal)).not.toMatch(FORBIDDEN_TRADE_VOCABULARY);
      }
    }
  });

  it("performs no network call (no LLM, no Research, no provider)", () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (() => {
      throw new Error("Signal Engine must never perform network I/O");
    }) as typeof fetch;
    try {
      const signal = assessOne(
        buildEngineInput({ situations: [buildSituation(), buildEventSituation()] }),
      );
      expect(signal.direction).toBe("POSITIVE");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("structurally unsupported input fails closed to an empty result", () => {
    expect(assessSignals(null as unknown as SignalEngineInput)).toEqual([]);
    expect(assessSignals({} as SignalEngineInput)).toEqual([]);
    expect(
      assessSignals({
        ...buildEngineInput(),
        evaluatedAt: undefined,
      } as unknown as SignalEngineInput),
    ).toEqual([]);
  });
});
