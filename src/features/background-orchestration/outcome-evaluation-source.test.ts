import { describe, expect, it } from "vitest";
import { resolveOutcomeEvaluationInputsForProduction } from "@/features/background-orchestration/outcome-evaluation-source";
import {
  buildRadarSituationRecordFixture,
  buildThesisSnapshot,
} from "@/features/thesis-lifecycle/test-fixtures";
import type { RadarSituationRecord } from "@/features/radar-engine/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

function stubClient(rows: RadarSituationRecord[]): SupabaseClient<Database> {
  const query = {
    select: () => query,
    limit: async () => ({ data: rows.map((payload) => ({ payload })), error: null }),
  };
  return { from: () => query } as unknown as SupabaseClient<Database>;
}

describe("background-orchestration/outcome-evaluation-source", () => {
  it("1. an evaluable situation (real thesis horizon + primarySymbol) maps to a full EvaluateSituationInput", async () => {
    const situation = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP", sinceAt: "2026-08-01T00:00:00.000Z" }),
    });
    const client = stubClient([situation]);
    const inputs = await resolveOutcomeEvaluationInputsForProduction(client);
    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toMatchObject({
      radarSituationId: situation.radarSituationId,
      symbol: "AAPL",
      expectedDirection: "POSITIVE",
      horizon: "SWING",
      anchorAt: "2026-08-01T00:00:00.000Z",
      invalidatedAt: null,
    });
  });

  it("2. a situation with no thesis is skipped — lacking horizon data", async () => {
    const client = stubClient([buildRadarSituationRecordFixture({ thesis: undefined })]);
    expect(await resolveOutcomeEvaluationInputsForProduction(client)).toEqual([]);
  });

  it("3. a situation with no primarySymbol (sector/market-wide) is skipped — nothing to fetch closes for", async () => {
    const client = stubClient([
      buildRadarSituationRecordFixture({
        primarySymbol: null,
        thesis: buildThesisSnapshot(),
      }),
    ]);
    expect(await resolveOutcomeEvaluationInputsForProduction(client)).toEqual([]);
  });

  it("4. an INVALIDATED situation derives invalidatedAt from its own updatedAt", async () => {
    const client = stubClient([
      buildRadarSituationRecordFixture({
        lifecycle: "INVALIDATED",
        updatedAt: "2026-08-05T00:00:00.000Z",
        thesis: buildThesisSnapshot(),
      }),
    ]);
    const [input] = await resolveOutcomeEvaluationInputsForProduction(client);
    expect(input.invalidatedAt).toBe("2026-08-05T00:00:00.000Z");
  });

  it("5. a still-ACTIVE situation has invalidatedAt: null", async () => {
    const client = stubClient([
      buildRadarSituationRecordFixture({ lifecycle: "ACTIVE", thesis: buildThesisSnapshot() }),
    ]);
    const [input] = await resolveOutcomeEvaluationInputsForProduction(client);
    expect(input.invalidatedAt).toBeNull();
  });

  it("6. a query error throws (the caller — service.ts's runOutcomeEvaluation executor — is responsible for the fail-closed boundary)", async () => {
    const failing = {
      select: () => failing,
      limit: async () => ({ data: null, error: { message: "relation does not exist" } }),
    };
    const client = { from: () => failing } as unknown as SupabaseClient<Database>;
    await expect(resolveOutcomeEvaluationInputsForProduction(client)).rejects.toThrow();
  });

  it("7. setupQualityBand/causeClassification pass through when present, null when absent", async () => {
    const withGuidance = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot(),
      cause: { classification: "CAUSE_UNKNOWN" } as never,
      decisionGuidance: {
        setupQuality: { score: 70, band: "HIGH_QUALITY", hardGateApplied: false, reasonCodes: [] },
        actionConfidence: { score: 70, band: "HIGH", reasonCodes: [] },
        action: "MONITOR",
        strongActionEligibility: "BLOCKED_POLICY",
        positionSizing: { status: "POSITION_SIZE_UNAVAILABLE", reasonCodes: [] },
        reasonCodes: [],
      },
    });
    const client = stubClient([withGuidance]);
    const [input] = await resolveOutcomeEvaluationInputsForProduction(client);
    expect(input.setupQualityBand).toBe("HIGH_QUALITY");
    expect(input.causeClassification).toBe("CAUSE_UNKNOWN");
  });

  it("8. no thesis AND no primarySymbol together are still cleanly skipped without a crash", async () => {
    const client = stubClient([
      buildRadarSituationRecordFixture({ thesis: undefined, primarySymbol: null }),
    ]);
    expect(await resolveOutcomeEvaluationInputsForProduction(client)).toEqual([]);
  });
});
