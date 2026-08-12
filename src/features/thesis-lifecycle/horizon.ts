import {
  MOMENTUM_HORIZON_LABEL,
  type MarketFactWindow,
} from "@/features/market-intelligence/types";
import type { ThesisHorizon } from "@/features/thesis-lifecycle/types";

/**
 * Phase 4K — derives the thesis's horizon from the situation's own window,
 * reusing Phase 2's `MOMENTUM_HORIZON_LABEL` mapping verbatim (no second
 * horizon taxonomy). `RadarSituation` has no dedicated `window` field of
 * its own — `assessment.ts`'s `buildSummaryFacts()` already encodes it as
 * a `window=<W>` token in `summaryFacts` whenever the anchoring
 * `FusedSituation.window` is non-null (see `radar-engine/assessment.ts`) —
 * parsed here rather than duplicating that derivation or widening
 * `RadarSituation`'s own contract for a value it already effectively
 * carries.
 */

const WINDOW_TOKEN_PATTERN = /^window=(.+)$/;
const KNOWN_WINDOWS: ReadonlySet<string> = new Set(Object.keys(MOMENTUM_HORIZON_LABEL));

export function deriveThesisHorizon(summaryFacts: string[]): ThesisHorizon {
  for (const fact of summaryFacts) {
    const match = WINDOW_TOKEN_PATTERN.exec(fact);
    if (!match) continue;
    const window = match[1];
    if (KNOWN_WINDOWS.has(window)) {
      return MOMENTUM_HORIZON_LABEL[window as MarketFactWindow];
    }
  }
  return "UNKNOWN";
}
