import {
  buildDiscoveryCauseAttribution,
  buildDiscoverySituation,
} from "@/features/discovery-bridge/converter";
import { selectDiscoveryCandidatesForUser } from "@/features/discovery-bridge/eligibility";
import type { CauseAttributionResult } from "@/features/cause-attribution/types";
import type { FusedSituation } from "@/features/intelligence-fusion/types";
import type { GlobalCandidateState } from "@/features/market-scanner/types";

/**
 * Market Intelligence V2 Final Bridge Phase — the one function
 * `radar-engine/service.ts` calls: turns this user's eligible slice of the
 * shared, already-computed Global Candidate list into ready-to-merge
 * `FusedSituation`s + `CauseAttributionResult`s. Pure, zero I/O — the
 * caller already has `discoveryCandidates` (read once from
 * `market-scanner`'s persisted `global_candidates`, never re-scanned per
 * user) and this user's own `holdingsSymbols`/`watchlistSymbols`.
 */
export type DiscoveryRadarInput = {
  situations: FusedSituation[];
  causeAttributions: CauseAttributionResult[];
};

export function buildDiscoveryRadarInputForUser(
  discoveryCandidates: GlobalCandidateState[],
  holdingsSymbols: string[],
  watchlistSymbols: string[],
): DiscoveryRadarInput {
  const eligible = selectDiscoveryCandidatesForUser(
    discoveryCandidates,
    holdingsSymbols,
    watchlistSymbols,
  );

  const situations: FusedSituation[] = [];
  const causeAttributions: CauseAttributionResult[] = [];

  for (const candidate of eligible) {
    const bundle = buildDiscoverySituation(candidate);
    if (!bundle) continue;
    situations.push(bundle.situation);
    causeAttributions.push(buildDiscoveryCauseAttribution(bundle));
  }

  return { situations, causeAttributions };
}
