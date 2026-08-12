import type { CompanyFact } from "@/features/company-intelligence/types";
import type { FinancialEvent } from "@/features/event-intelligence/types";
import type { MacroFact } from "@/features/macro-intelligence/types";
import type { MarketFact } from "@/features/market-intelligence/types";
import type { RelationshipEdge } from "@/features/relationship-graph/types";
import type { SectorFact } from "@/features/sector-intelligence/types";
import type { IntelligenceSignal } from "@/features/intelligence-engine/types";
import type { FusedEvidence, FusionAssociation } from "@/features/intelligence-fusion/types";
import type { FinancialEventDirection } from "@/features/event-intelligence/types";

/**
 * Phase 5H — evidence constructors: each converts ONE upstream item into a
 * `FusedEvidence` envelope by reference (refId + structured summaryKey),
 * never copying payloads and never re-deriving values. Plus the shared
 * dedup/truncation used by every situation.
 */

/** Sign of an already-computed return — the only "direction inference" Fusion ever performs, and it's arithmetic on a real upstream number, not a judgment. */
export function directionFromValue(value: number): FinancialEventDirection {
  if (value > 0) return "POSITIVE";
  if (value < 0) return "NEGATIVE";
  return "UNKNOWN";
}

export function evidenceFromMarketFact(
  fact: MarketFact,
  association: FusionAssociation,
): FusedEvidence {
  return {
    refId: fact.id,
    // VOLUME is its own family (participation, not direction) — every other
    // MarketFactType stays "market" (see `types.ts`'s `FusionEvidenceFamily`
    // doc comment for why this split exists).
    family: fact.factType === "VOLUME" ? "volume" : "market",
    association,
    direction:
      fact.factType === "MOMENTUM" || fact.factType === "BENCHMARK_RELATIVE_RETURN"
        ? directionFromValue(fact.value)
        : null,
    summaryKey: `market:${fact.factType.toLowerCase()}:${fact.window ?? "na"}=${fact.value}`,
    isSimulated: fact.isSimulated,
    provenance: fact.isSimulated ? "FALLBACK" : "LIVE",
  };
}

export function evidenceFromSectorFact(
  fact: SectorFact,
  association: FusionAssociation,
): FusedEvidence {
  return {
    refId: fact.id,
    family: "sector",
    association,
    direction: typeof fact.value === "number" ? directionFromValue(fact.value) : null,
    summaryKey: `sector:${fact.factType.toLowerCase()}:${fact.window ?? "na"}=${fact.value}`,
    isSimulated: fact.isSimulated,
    provenance: fact.provenance,
  };
}

export function evidenceFromCompanyFact(fact: CompanyFact): FusedEvidence {
  return {
    refId: fact.id,
    family: "company",
    // Fundamentals are always background enrichment — never load-bearing
    // for what the situation IS (Fusion Rule #7).
    association: "CONTEXT_ONLY",
    direction: null,
    summaryKey: `company:${fact.factType.toLowerCase()}=${fact.value}`,
    isSimulated: fact.isSimulated,
    provenance: fact.isSimulated ? "FALLBACK" : "LIVE",
  };
}

export function evidenceFromEvent(
  event: FinancialEvent,
  association: FusionAssociation,
): FusedEvidence {
  return {
    refId: event.id,
    family: "event",
    association,
    direction: event.direction,
    summaryKey: `event:${event.eventType.toLowerCase()}:direction=${event.direction}:materiality=${event.materiality}`,
    isSimulated: event.isSimulated,
    provenance: event.provenance,
  };
}

export function evidenceFromMacroFact(
  fact: MacroFact,
  association: FusionAssociation,
): FusedEvidence {
  return {
    refId: fact.id,
    family: "macro",
    association,
    // Macro facts carry their own trend/regime — but never a market
    // direction claim (Fusion Rule #6 / no-predictions).
    direction: null,
    summaryKey: `macro:${fact.factType.toLowerCase()}=${fact.value}${fact.trend ? `:trend=${fact.trend}` : ""}${fact.regime ? `:regime=${fact.regime}` : ""}`,
    isSimulated: fact.isSimulated,
    provenance: fact.provenance,
  };
}

export function evidenceFromEdge(edge: RelationshipEdge): FusedEvidence {
  return {
    refId: edge.id,
    family: "relationship",
    association: "CONFIRMED_RELATIONSHIP",
    direction: null,
    summaryKey: `relationship:${edge.type.toLowerCase()}${edge.window ? `:${edge.window}` : ""}`,
    isSimulated: edge.isSimulated,
    provenance: edge.provenance,
  };
}

export function evidenceFromSignal(signal: IntelligenceSignal): FusedEvidence {
  const direction: FinancialEventDirection =
    signal.direction === "positive"
      ? "POSITIVE"
      : signal.direction === "negative"
        ? "NEGATIVE"
        : "UNKNOWN";
  return {
    refId: signal.id,
    family: "signal",
    // Evaluator signals are an additive relevance/context layer over the
    // same underlying facts — never independent structural proof of the
    // situation (Fusion Rule #9).
    association: "CONTEXT_ONLY",
    direction,
    summaryKey: `signal:${signal.evaluator}:strength=${signal.strength}`,
    // Signals are derived from the same real fact layer; they carry no
    // simulation flag of their own — treated as live derived context.
    isSimulated: false,
    provenance: "LIVE",
  };
}

const ASSOCIATION_PRIORITY: Record<FusionAssociation, number> = {
  CONFIRMED_RELATIONSHIP: 0,
  CO_OCCURRING: 1,
  CONTEXT_ONLY: 2,
};

/**
 * Dedup (by refId — the same upstream item attached twice counts once, so
 * a duplicate can never inflate family diversity or evidence count) then
 * deterministic truncation: structural evidence first, context last, refId
 * tie-break. Never random.
 */
export function dedupeAndCapEvidence(evidence: FusedEvidence[], cap: number): FusedEvidence[] {
  const byRefId = new Map<string, FusedEvidence>();
  for (const item of evidence) {
    // First occurrence wins — constructors are deterministic per source,
    // so any duplicate is byte-identical anyway.
    if (!byRefId.has(item.refId)) byRefId.set(item.refId, item);
  }
  return Array.from(byRefId.values())
    .sort(
      (a, b) =>
        ASSOCIATION_PRIORITY[a.association] - ASSOCIATION_PRIORITY[b.association] ||
        a.refId.localeCompare(b.refId),
    )
    .slice(0, cap);
}
