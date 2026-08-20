/**
 * Master Brain — canonical Evidence contract (Phase 1, §1.6/§1.7).
 *
 * This codebase currently has THREE incompatible things called "evidence
 * family" (documented in `evidence-engine/types.ts`'s own comment and
 * confirmed in the Brain rebuild audit):
 * - `FusionEvidenceFamily` (`intelligence-fusion/types.ts`) — an 8-value
 *   coarse PROVENANCE-DOMAIN split (market/volume/company/event/macro/
 *   sector/relationship/signal).
 * - Research Engine's `EvidenceFamily` — a DEDUP-GROUPING construct.
 * - Evidence Engine V2.1's own `EvidenceFamily` — an 11-value, finer
 *   SEMANTIC taxonomy.
 *
 * This module does NOT add a fourth meaning. It gives the three real,
 * different concepts three distinct canonical names so future Master
 * Brain code never has to guess which "family" a caller means:
 *
 * - `ProvenanceClass`   ~ what `FusionEvidenceFamily` actually encodes.
 * - `SemanticEvidenceCategory` ~ what Evidence Engine V2.1's `EvidenceFamily` encodes.
 * - `EvidenceDedupGroupId` ~ what Research Engine's `EvidenceFamily` encodes
 *   (an opaque grouping key, not a closed enum — dedup groups are derived,
 *   not enumerated).
 *
 * See `adapters/evidence-family-adapter.ts` for the mapping from each
 * legacy type to these three.
 */

/** Coarse provenance domain — mirrors `FusionEvidenceFamily`'s real meaning under a name that can't be confused with the other two. */
export type ProvenanceClass =
  "MARKET" | "VOLUME" | "COMPANY" | "EVENT" | "MACRO" | "SECTOR" | "RELATIONSHIP" | "SIGNAL";

/**
 * Fine-grained semantic category — mirrors Evidence Engine V2.1's
 * `EvidenceFamily` (11 values). Kept separate from `ProvenanceClass`: e.g.
 * `PRICE_MOMENTUM`/`VOLATILITY`/`RELATIVE_STRENGTH` are all `"MARKET"` under
 * `ProvenanceClass` but are three independent semantic categories here.
 */
export type SemanticEvidenceCategory =
  | "PRICE_MOMENTUM"
  | "VOLUME_LIQUIDITY"
  | "VOLATILITY"
  | "RELATIVE_STRENGTH"
  | "SECTOR_PEER"
  | "FUNDAMENTAL"
  | "NEWS_CATALYST"
  | "MACRO"
  | "MARKET_REGIME"
  | "HISTORICAL_BEHAVIOR"
  | "PORTFOLIO_PERSONAL";

/**
 * The higher-level "information family" a `SemanticEvidenceCategory`
 * belongs to (§1.7 — Evidence Independence foundation). Two categories in
 * the SAME information family should not automatically count as
 * independent confirmations of a setup (e.g. RSI and MACD are both
 * `MOMENTUM`). This phase only needs the grouping, not final scoring — see
 * `information-family.ts`.
 */
export type EvidenceInformationFamily =
  | "PRICE_STRUCTURE"
  | "MOMENTUM"
  | "VOLUME_PARTICIPATION"
  | "VOLATILITY"
  | "RELATIVE_STRENGTH"
  | "FUNDAMENTALS"
  | "CATALYSTS"
  | "MARKET_SECTOR";

/** Opaque dedup-grouping key — a derived value (e.g. hash of subject+window+category), never a closed enum. Mirrors Research Engine's `EvidenceFamily` role without reusing its name. */
export type EvidenceDedupGroupId = string & { readonly __brand: "EvidenceDedupGroupId" };

export function toEvidenceDedupGroupId(raw: string): EvidenceDedupGroupId {
  return raw as EvidenceDedupGroupId;
}

/** Source-quality/reliability band for one evidence item — distinct from the item's own directional strength. Same 4-value scale as `ReliabilityBand` (`reliability/types.ts`) — deliberately identical, not a near-synonym, so the two never drift apart. */
export type EvidenceReliabilityBand = "HIGH" | "MODERATE" | "LOW" | "UNRELIABLE";

/** How this evidence item relates to the thesis/setup it's attached to. */
export type EvidenceRelationship = "SUPPORTS" | "CONTRADICTS" | "NEUTRAL";

/**
 * The canonical Evidence contract. Every field here is either already
 * computed by an existing engine (this type does not compute anything
 * itself) or is a structural identifier/timestamp. Legacy evidence shapes
 * (`FusedEvidence`, `CauseDriver`, Research Engine's `EvidenceItem`,
 * Evidence Engine V2.1's own contract, `SignalEvidenceRef`) all map into
 * this shape via `adapters/evidence-family-adapter.ts` — this type does not
 * replace any of them as a source of truth.
 */
export type CanonicalEvidence = {
  /** Stable id, traceable back to the source record this was adapted from — never a copied payload. */
  evidenceId: string;
  /** The upstream record this was adapted from, e.g. `"fused-situation:<id>"`, `"signal-evidence-ref:<refId>"` — for traceability, not for re-fetching. */
  sourceRef: string;

  /** `null` when the adapting source genuinely can't determine this without guessing — e.g. `SignalEvidenceRef` (top-level Signal Engine) carries `ProvenanceClass` (via `FusionEvidenceFamily`) but no semantic-category read at all. Never approximated. */
  semanticCategory: SemanticEvidenceCategory | null;
  /** `null` iff `semanticCategory` is `null` — always derived from it, never independently guessed. */
  informationFamily: EvidenceInformationFamily | null;
  provenanceClass: ProvenanceClass;
  dedupGroupId: EvidenceDedupGroupId | null;

  relationship: EvidenceRelationship;
  reliability: EvidenceReliabilityBand;

  /** When the underlying fact/event was true in the world — `null` when the source doesn't carry this (never fabricated). */
  effectiveAt: string | null;
  /** When Wavjor actually ingested/observed this evidence — always present (it's when the adapter ran). */
  observedAt: string;

  /** Whether this evidence is real (`LIVE`/`CACHED_LIVE`) or simulated/mock — reuses the Research Engine's existing provenance-status vocabulary, never a new parallel one. Imported by the adapter layer, not redefined here to avoid a circular type dependency. */
  isEvidentiary: boolean;
};
