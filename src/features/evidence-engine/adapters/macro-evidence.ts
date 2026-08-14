import type { MacroFact } from "@/features/macro-intelligence/types";
import { deriveFreshness } from "@/features/evidence-engine/decay-policy";
import { deriveReliability } from "@/features/evidence-engine/reliability";
import { strengthFromScore } from "@/features/evidence-engine/strength";
import type { EvidenceItem } from "@/features/evidence-engine/types";

/**
 * Evidence Engine V2.1 Phase 17 — `MACRO` evidence, built from `MacroFact`
 * (`macro-intelligence/`, real FRED data — see the audit). OPTIONAL
 * adapter, same reasoning as `fundamental-evidence.ts`: `MacroFact[]`
 * doesn't currently reach the Radar/Cause-Attribution pipeline directly
 * (only via the single coarse `MACRO`-typed `CauseDriver`, when one is
 * attached) — a caller without macro facts on hand simply omits this
 * input.
 *
 * Direction is ALWAYS `NEUTRAL` here — this mirrors Intelligence Fusion's
 * own explicit rule (`evidenceFromMacroFact`'s doc comment: "never a market
 * direction claim"). Macro context is real and worth showing, but this
 * engine has no deterministic, defensible rule mapping "CPI accelerating"
 * or "yield curve inverted" to a specific asset's supportive/contradictory
 * case — inventing one here would be exactly the kind of overreach the
 * rest of this codebase's evidence pipeline deliberately avoids.
 */
export function fromMacroFacts(facts: MacroFact[], now: string): EvidenceItem[] {
  return facts.map((fact) => {
    const trendText = fact.trend ? `, trend: ${fact.trend.toLowerCase()}` : "";
    const regimeText = fact.regime ? `, regime: ${fact.regime.toLowerCase()}` : "";
    return {
      id: `evidence:MACRO:${fact.factType.toLowerCase()}:${fact.period}`,
      family: "MACRO",
      kind: fact.factType.toLowerCase(),
      scope: "MACRO",
      assetSymbol: null,
      direction: "NEUTRAL",
      strength: strengthFromScore(30), // context-only, deliberately low standalone strength
      reliability: deriveReliability("MACRO_PRIMARY", fact.provenance),
      freshness: deriveFreshness({ family: "MACRO", observedAt: fact.observedAt, now }),
      observedAt: fact.observedAt,
      source: { type: "MACRO_PRIMARY", name: fact.sourceFamily, refId: fact.id, url: null },
      provenance: fact.provenance,
      isSimulated: fact.isSimulated,
      title: fact.factType.replace(/_/g, " "),
      summary: `${fact.factType.replace(/_/g, " ")}: ${fact.value}${fact.unit === "PERCENT" ? "%" : ""}${trendText}${regimeText}.`,
      rawMetric: fact.value,
      normalizedValue: null,
      timeframe: null,
      expiresAt: null,
      metadata: { seriesId: fact.seriesId },
    };
  });
}
