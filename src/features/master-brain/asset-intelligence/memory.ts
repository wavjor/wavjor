import type { AssetState } from "@/features/master-brain/global/types";
import type {
  AssetMemory,
  SetupArchetypeLabel,
} from "@/features/master-brain/asset-intelligence/types";

/**
 * Master Brain Phase 5 §5.16 — Asset State Memory. Consumes the previous
 * `AssetState` when available and tracks persistence/transition facts —
 * memory, never learning (§5.16's explicit boundary: no threshold here
 * ever adapts based on this history, mirrors `MarketState.memory`'s own
 * discipline in `regime.ts`'s `computeMemory()`).
 */
export function computeAssetMemory(
  previous: AssetState | null,
  nextArchetypeLabel: SetupArchetypeLabel,
): AssetMemory {
  if (!previous) {
    return {
      previousArchetype: null,
      archetypeDurationTicks: 1,
      archetypeTransitionCount: 0,
      previousTrendAlignment: null,
      previousRelativeStrengthState: null,
      previousFundamentalHealth: null,
      previousConflictTypes: [],
    };
  }

  const archetypeChanged = previous.setupArchetype.label !== nextArchetypeLabel;

  return {
    previousArchetype: previous.setupArchetype.label,
    archetypeDurationTicks: archetypeChanged ? 1 : previous.memory.archetypeDurationTicks + 1,
    archetypeTransitionCount: previous.memory.archetypeTransitionCount + (archetypeChanged ? 1 : 0),
    previousTrendAlignment: previous.trendDNA.alignment,
    previousRelativeStrengthState: previous.relativeStrength.vsMarket.state,
    previousFundamentalHealth: previous.fundamentalThesis.health,
    previousConflictTypes: previous.conflicts.map((c) => c.type),
  };
}
