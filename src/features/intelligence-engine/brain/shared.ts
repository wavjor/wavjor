import { priorityBandFromScore, strengthToScore } from "@/features/intelligence-engine/scoring";
import { categoryForSymbol } from "@/features/intelligence-engine/evaluators/market-environment";
import { ASSET_CATEGORY_LABEL, type AssetCategory } from "@/lib/mock-assets-data";
import type {
  IntelligenceSignal,
  IntelligenceStory,
  SignalEntity,
  SignalEvidence,
} from "@/features/intelligence-engine/types";
import type {
  BrainFinding,
  CompoundFinding,
  CompoundFindingRelationshipKind,
  ConflictFinding,
  ConflictKind,
} from "@/features/intelligence-engine/brain/types";

/** `IntelligenceStory` names its entity field `primaryEntity`; `CompoundFinding`/`ConflictFinding` name theirs `entity`. This is the one shared accessor every Brain module needing "the finding's real-world subject" should use, rather than each re-deriving the same `"primaryEntity" in finding` narrowing. */
export function entityOf(finding: IntelligenceStory | BrainFinding): SignalEntity {
  if ("primaryEntity" in finding) return finding.primaryEntity;
  return finding.entity;
}

/** Deterministic, reproducible id — same discipline as `evaluators/shared.ts`'s `signalId()`, never a random UUID. */
export function brainId(prefix: string, ...parts: (string | number)[]): string {
  return [prefix, ...parts.map((part) => String(part).toLowerCase())].join(":");
}

/** The real category label (e.g. "US Stocks") for a real holding/watchlist symbol — reuses `categoryForSymbol()` (already exported by `market-environment.ts`) and the same `ASSET_CATEGORY_LABEL` catalog `computePortfolioMetrics()` itself uses. Never a second/invented taxonomy. */
export function categoryLabelForSymbol(symbol: string): string | null {
  const category = categoryForSymbol(symbol);
  return category ? (ASSET_CATEGORY_LABEL[category as AssetCategory] ?? null) : null;
}

/** True when two signals plausibly concern the same real exposure — either the exact same symbol, or two symbols in the same real category. Used by both Relationship and Conflict rules so "overlap" means the same thing everywhere. */
export function sameOrOverlappingEntity(a: SignalEntity, b: SignalEntity): boolean {
  if (a.symbol && b.symbol) {
    if (a.symbol === b.symbol) return true;
    const labelA = categoryLabelForSymbol(a.symbol);
    const labelB = categoryLabelForSymbol(b.symbol);
    return Boolean(labelA && labelB && labelA === labelB);
  }
  if (a.type === "category" && b.symbol) {
    return a.label === categoryLabelForSymbol(b.symbol);
  }
  if (b.type === "category" && a.symbol) {
    return b.label === categoryLabelForSymbol(a.symbol);
  }
  return a.type === b.type && a.label === b.label;
}

/**
 * Builds a `CompoundFinding` from >=2 real constituent signals. Confidence is
 * always `min()` of constituents (section 8 of the accepted architecture —
 * "compound confidence must never exceed the weakest required constituent
 * confidence"); `priority`/`strength` reuse the existing 0-100 scales from
 * `scoring.ts` rather than inventing a new one. `storyIds` starts empty —
 * `brain.ts` fills it in once `IntelligenceStory[]` is also available.
 */
export function buildCompoundFinding(input: {
  relationshipKind: CompoundFindingRelationshipKind;
  constituents: IntelligenceSignal[];
  headline: string;
  summary: string;
  entity: SignalEntity;
}): CompoundFinding {
  const { relationshipKind, constituents, headline, summary, entity } = input;
  const confidence = Math.round(Math.min(...constituents.map((s) => s.confidence)));
  const strength = Math.round(Math.max(...constituents.map((s) => strengthToScore(s.strength))));
  const priority = Math.round(Math.max(...constituents.map((s) => s.priority)));
  const evidence: SignalEvidence[] = constituents.flatMap((s) => s.evidence);

  return {
    id: brainId("compound", relationshipKind, ...constituents.map((s) => s.id)),
    kind: "compound",
    signalIds: constituents.map((s) => s.id),
    storyIds: [],
    relationshipKind,
    headline,
    summary,
    strength,
    confidence,
    entity,
    evidence,
    priority,
    priorityBand: priorityBandFromScore(priority),
  };
}

/** Builds a `ConflictFinding` from exactly 2 opposing signals. Never decides which side is "correct" — `summary` must always be supplied by the caller stating both sides. `severity`/`priority` are `min()` of both sides — a conflict is only as significant as its weaker side. */
export function buildConflictFinding(input: {
  conflictKind: ConflictKind;
  a: IntelligenceSignal;
  b: IntelligenceSignal;
  headline: string;
  summary: string;
  entity: SignalEntity;
}): ConflictFinding {
  const { conflictKind, a, b, headline, summary, entity } = input;
  const severity = Math.round(Math.min(a.priority, b.priority));
  const confidence = Math.round(Math.min(a.confidence, b.confidence));

  return {
    id: brainId("conflict", conflictKind, a.id, b.id),
    kind: "conflict",
    signalIds: [a.id, b.id],
    conflictKind,
    severity,
    headline,
    summary,
    entity,
    evidence: [...a.evidence, ...b.evidence],
    priority: severity,
    priorityBand: priorityBandFromScore(severity),
    confidence,
  };
}
