import type { EnvironmentSignal } from "@/lib/environment-signals";
import { deriveFreshness } from "@/features/evidence-engine/decay-policy";
import { deriveReliability } from "@/features/evidence-engine/reliability";
import { strengthFromScore } from "@/features/evidence-engine/strength";
import type { EvidenceItem } from "@/features/evidence-engine/types";

/**
 * Evidence Engine V2.1 Phase 16 — supplementary `MARKET_REGIME` evidence,
 * built from `EnvironmentSignal[]` (`lib/environment-signals.ts`'s
 * `buildEnvironmentSignals()` — the same real index-derived signals the
 * Dashboard's "What Changed" strip and `market-environment.ts`'s Intelligence
 * Signal evaluator already use; see that evaluator's own doc comment: "no
 * macro regime, sector-breadth, or Fed-impact inference, since none of that
 * data exists in this app").
 *
 * `cause-driver-evidence.ts`'s `MARKET_MOVE` mapping already supplies
 * `MARKET_REGIME` evidence WHEN Cause Attribution has classified a specific
 * driver for a situation (with a real thesis-relative direction). This
 * adapter is deliberately narrower and always-available: it surfaces the
 * broader "what's the market doing right now" context every situation sits
 * in, independent of whether Cause Attribution fired for it. Because this
 * adapter has no situation-level thesis to compare against, direction is
 * always `NEUTRAL` — same conservative reasoning as `macro-evidence.ts` — it
 * never claims to support or contradict a specific asset's case on its own.
 */
export function fromEnvironmentSignals(signals: EnvironmentSignal[], now: string): EvidenceItem[] {
  return signals.map((signal) => ({
    id: `evidence:MARKET_REGIME:${signal.id}:market`,
    family: "MARKET_REGIME",
    kind: signal.id,
    scope: "MARKET",
    assetSymbol: null,
    direction: "NEUTRAL",
    strength: strengthFromScore(
      signal.direction === "neutral" ? 20 : signal.strengthLabel === "Strong" ? 60 : 40,
    ),
    reliability: deriveReliability("MARKET_DATA", "LIVE"),
    freshness: deriveFreshness({ family: "MARKET_REGIME", observedAt: now, now }),
    observedAt: now,
    source: { type: "MARKET_DATA", name: "getMarketIndices() -> buildEnvironmentSignals()", refId: null, url: null },
    provenance: "LIVE",
    isSimulated: false,
    title: signal.label,
    summary: `${signal.label}: ${signal.strengthLabel.toLowerCase()}. ${signal.description}`,
    rawMetric: signal.strengthLabel,
    normalizedValue: null,
    timeframe: null,
    expiresAt: null,
    metadata: {},
  }));
}
