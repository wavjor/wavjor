import { buildFusedSituations } from "@/features/intelligence-fusion/builder";
import { buildFusionInput } from "@/features/intelligence-fusion/test-fixtures";
import { FIXTURE_OBSERVED_AT } from "@/features/relationship-graph/test-fixtures";
import type { FusedSituation } from "@/features/intelligence-fusion/types";
import type { FusionFactsInput } from "@/features/intelligence-fusion/builder";
import type { CauseAttributionFactsInput } from "@/features/cause-attribution/builder";

/**
 * Test-only fixture for `cause-attribution` — never imported by production
 * code. Runs the REAL, already-tested Fusion builder over the supplied
 * facts, so cause-attribution tests exercise the exact same `FusedSituation`
 * shape Signal/Radar Engine would receive, never a hand-crafted
 * approximation that could silently drift from Fusion's real contract.
 */
export { FIXTURE_OBSERVED_AT };

export function buildCauseScenario(input: Partial<FusionFactsInput>): {
  situations: FusedSituation[];
  facts: CauseAttributionFactsInput;
} {
  const fusionInput = buildFusionInput(input);
  const situations = buildFusedSituations(fusionInput);
  return {
    situations,
    facts: {
      financialEvents: fusionInput.financialEvents,
      marketFacts: fusionInput.marketFacts,
      sectorFacts: fusionInput.sectorFacts,
    },
  };
}

export function daysBefore(iso: string, days: number): string {
  return new Date(new Date(iso).getTime() - days * 86_400_000).toISOString();
}

export function daysAfter(iso: string, days: number): string {
  return new Date(new Date(iso).getTime() + days * 86_400_000).toISOString();
}
