import type {
  FusedEvidence,
  FusedSituationScope,
  FusedSituationType,
  FusionConfidence,
  FusionConflict,
  FusionImportance,
  FusionRelevance,
  FusionResearchNeed,
} from "@/features/intelligence-fusion/types";
import type { FinancialEvent, FinancialEventDirection } from "@/features/event-intelligence/types";
import type { MacroFact } from "@/features/macro-intelligence/types";

/**
 * Phase 5H — deterministic, reason-coded scoring. Three hard separations:
 * - CONFIDENCE (how well-evidenced is this situation) rewards distinct
 *   LIVE evidence FAMILIES, never raw fact count — ten facts from one
 *   family corroborate nothing new, and simulated evidence adds zero.
 * - OBJECTIVE IMPORTANCE takes no personal input of any kind — a large
 *   position can never make a trivial event "important".
 * - PERSONAL RELEVANCE is the only user-dependent computation, and its
 *   output feeds nothing else.
 */

// ---------------------------------------------------------------------------
// Confidence (Fusion Rule #11)
// ---------------------------------------------------------------------------

const CONFIDENCE_BASE = 40;
/** Per distinct LIVE evidence family beyond the first. */
const CONFIDENCE_FAMILY_DIVERSITY_STEP = 12;
const CONFIDENCE_FAMILY_DIVERSITY_MAX_BONUS = 36;
const CONFIDENCE_TENSION_PENALTY = 10;
const CONFIDENCE_TENSION_MAX_PENALTY = 20;
const CONFIDENCE_SIMULATED_ANCHOR_PENALTY = 15;
const CONFIDENCE_ANCHOR_BONUS: Record<"HIGH" | "MODERATE" | "LOW", number> = {
  HIGH: 10,
  MODERATE: 5,
  LOW: 0,
};
const CONFIDENCE_MIN = 5;
const CONFIDENCE_MAX = 95;

export type ConfidenceInput = {
  evidence: FusedEvidence[];
  conflicts: FusionConflict[];
  /** The anchoring evidence's own upstream certainty where one exists (a 5D event's classification confidence) — `null` for anchors without one. */
  anchorCertainty: "HIGH" | "MODERATE" | "LOW" | null;
  anchorIsSimulated: boolean;
};

export function computeFusionConfidence(input: ConfidenceInput): FusionConfidence {
  const reasons: string[] = [`base:${CONFIDENCE_BASE}`];
  let score = CONFIDENCE_BASE;

  // Distinct LIVE families only — simulated evidence never corroborates,
  // and duplicates within one family count once (Set semantics).
  const liveFamilies = new Set(
    input.evidence.filter((item) => !item.isSimulated).map((item) => item.family),
  );
  const diversityBonus = Math.min(
    CONFIDENCE_FAMILY_DIVERSITY_MAX_BONUS,
    Math.max(0, liveFamilies.size - 1) * CONFIDENCE_FAMILY_DIVERSITY_STEP,
  );
  if (diversityBonus > 0) {
    score += diversityBonus;
    reasons.push(`bonus:live-family-diversity=${liveFamilies.size}`);
  }

  if (input.anchorCertainty) {
    const bonus = CONFIDENCE_ANCHOR_BONUS[input.anchorCertainty];
    if (bonus > 0) {
      score += bonus;
      reasons.push(`bonus:anchor-certainty=${input.anchorCertainty}`);
    }
  }

  const tensionPenalty = Math.min(
    CONFIDENCE_TENSION_MAX_PENALTY,
    input.conflicts.length * CONFIDENCE_TENSION_PENALTY,
  );
  if (tensionPenalty > 0) {
    score -= tensionPenalty;
    reasons.push(`penalty:tension=${input.conflicts.length}`);
  }

  if (input.anchorIsSimulated) {
    score -= CONFIDENCE_SIMULATED_ANCHOR_PENALTY;
    reasons.push("penalty:simulated-anchor");
  }

  return {
    score: Math.min(CONFIDENCE_MAX, Math.max(CONFIDENCE_MIN, score)),
    reasons,
  };
}

// ---------------------------------------------------------------------------
// Objective importance (Fusion Rule #12) — zero personal input
// ---------------------------------------------------------------------------

const IMPORTANCE_HIGH_FLOOR = 60;
const IMPORTANCE_MEDIUM_FLOOR = 45;
const CROSS_DOMAIN_ALIGNMENT_BONUS = 10;
/** Distinct live families required before the alignment bonus applies. */
const CROSS_DOMAIN_ALIGNMENT_MIN_FAMILIES = 3;

const EVENT_MATERIALITY_BASE: Record<FinancialEvent["materiality"], number> = {
  HIGH: 70,
  MODERATE: 50,
  LOW: 30,
};

const MOVE_SCOPE_BASE: Record<FusedSituationScope, number> = {
  // A company-specific divergence is objectively the most notable kind of
  // move (something happened to THIS company that didn't happen to its
  // sector or the market); aligned moves are routine.
  COMPANY_SPECIFIC: 65,
  MIXED: 50,
  SECTOR_LEVEL: 45,
  MARKET_LEVEL: 40,
  UNKNOWN: 30,
};

export type ImportanceInput = {
  situationType: FusedSituationType;
  scope: FusedSituationScope;
  eventMateriality: FinancialEvent["materiality"] | null;
  /** For MACRO_SHIFT anchors — whether the anchoring macro fact carries an inverted-curve regime (the one V1 regime classification). */
  macroRegime: MacroFact["regime"];
  evidence: FusedEvidence[];
  conflicts: FusionConflict[];
  /**
   * Ultimate Pass Part 5 §1/§3 — the situation's own anchoring direction.
   * Root-caused a real production case: an UNCLASSIFIED news event (no
   * confident event-type match, `direction: "UNKNOWN"`) on a heavily-covered
   * symbol (TSLA) still reached `importanceBand: "HIGH"`, purely because
   * `relationship`/`signal` family evidence — which exists for that ticker
   * on almost any given day, regardless of this specific article's content —
   * happened to also be present, satisfying `CROSS_DOMAIN_ALIGNMENT_MIN_FAMILIES`.
   * The bonus is meant to reward genuine independent corroboration of a
   * real directional claim (price+volume+relative-strength agreeing IS a
   * strong signal); it was never meant to reward "this popular ticker has
   * routine unrelated activity today" for a situation with no directional
   * read to actually corroborate. Gating on a real (non-UNKNOWN) direction
   * fixes exactly that case and changes nothing for the common case — every
   * ASSET_MOVE/SECTOR_MOVE/MARKET_MOVE situation and every confidently-
   * classified COMPANY_EVENT already has a real direction.
   */
  anchorDirection: FinancialEventDirection;
};

export function computeFusionImportance(input: ImportanceInput): FusionImportance {
  const reasons: string[] = [];
  let score: number;

  switch (input.situationType) {
    case "COMPANY_EVENT": {
      const materiality = input.eventMateriality ?? "LOW";
      score = EVENT_MATERIALITY_BASE[materiality];
      reasons.push(`base:event-materiality=${materiality}`);
      break;
    }
    case "ASSET_MOVE": {
      score = MOVE_SCOPE_BASE[input.scope];
      reasons.push(`base:move-scope=${input.scope}`);
      break;
    }
    case "SECTOR_MOVE": {
      score = 55;
      reasons.push("base:sector-divergence");
      break;
    }
    case "MARKET_MOVE": {
      score = 45;
      reasons.push("base:market-move");
      break;
    }
    case "MACRO_SHIFT": {
      score = input.macroRegime === "INVERTED" ? 65 : 50;
      reasons.push(
        input.macroRegime === "INVERTED" ? "base:macro-regime=INVERTED" : "base:macro-trend-shift",
      );
      break;
    }
    default: {
      score = 30;
      reasons.push("base:unknown-situation");
    }
  }

  const liveFamilies = new Set(
    input.evidence.filter((item) => !item.isSimulated).map((item) => item.family),
  );
  if (
    liveFamilies.size >= CROSS_DOMAIN_ALIGNMENT_MIN_FAMILIES &&
    input.conflicts.length === 0 &&
    input.anchorDirection !== "UNKNOWN"
  ) {
    score += CROSS_DOMAIN_ALIGNMENT_BONUS;
    reasons.push("bonus:cross-domain-alignment");
  } else if (liveFamilies.size >= CROSS_DOMAIN_ALIGNMENT_MIN_FAMILIES && input.anchorDirection === "UNKNOWN") {
    reasons.push("no-bonus:cross-domain-alignment-needs-a-real-direction");
  }

  const band =
    score >= IMPORTANCE_HIGH_FLOOR ? "HIGH" : score >= IMPORTANCE_MEDIUM_FLOOR ? "MEDIUM" : "LOW";
  return { score, band, reasons };
}

// ---------------------------------------------------------------------------
// Personal relevance (Fusion Rule #8) — the ONLY user-dependent computation
// ---------------------------------------------------------------------------

export type RelevanceInput = {
  affectedAssets: string[];
  situationType: FusedSituationType;
  holdings: { symbol: string; weightPercent: number }[];
  watchlistSymbols: string[];
};

export function computeFusionRelevance(input: RelevanceInput): FusionRelevance {
  const weightBySymbol = new Map(
    input.holdings.map((holding) => [holding.symbol.toUpperCase(), holding.weightPercent]),
  );
  const watchlist = new Set(input.watchlistSymbols.map((symbol) => symbol.toUpperCase()));

  const heldAffected = input.affectedAssets.filter((symbol) => weightBySymbol.has(symbol));
  const watchedAffected = input.affectedAssets.filter((symbol) => watchlist.has(symbol));

  if (heldAffected.length > 0) {
    return {
      tier: "HOLDING",
      reasons: heldAffected.map((symbol) => `affects-held-asset:${symbol}`),
      maxAffectedWeightPercent: Math.max(
        ...heldAffected.map((symbol) => weightBySymbol.get(symbol) ?? 0),
      ),
    };
  }
  if (watchedAffected.length > 0) {
    return {
      tier: "WATCHLIST",
      reasons: watchedAffected.map((symbol) => `affects-watched-asset:${symbol}`),
      maxAffectedWeightPercent: null,
    };
  }
  const isBroadContext =
    input.situationType === "MARKET_MOVE" ||
    input.situationType === "MACRO_SHIFT" ||
    input.situationType === "SECTOR_MOVE";
  if (isBroadContext && input.holdings.length > 0) {
    return { tier: "GENERAL", reasons: ["market-wide-context"], maxAffectedWeightPercent: null };
  }
  return { tier: "NONE", reasons: [], maxAffectedWeightPercent: null };
}

// ---------------------------------------------------------------------------
// Research need — deterministic, never auto-triggered
// ---------------------------------------------------------------------------

export function computeResearchNeed(input: {
  scope: FusedSituationScope;
  conflicts: FusionConflict[];
  hasCoOccurringEvent: boolean;
}): FusionResearchNeed {
  const hasEvidenceGap = input.conflicts.some((conflict) => conflict.type === "EVIDENCE_GAP");
  const hasDirectionMismatch = input.conflicts.some(
    (conflict) => conflict.type === "DIRECTION_MISMATCH",
  );

  // A company-specific divergence nobody can explain is the exact question
  // Research exists to answer.
  if (input.scope === "COMPANY_SPECIFIC" && hasEvidenceGap) return "RECOMMENDED";
  // An associated-but-unproven event, or directionally conflicting
  // evidence, is worth investigating but not urgent.
  if (input.hasCoOccurringEvent || hasDirectionMismatch) return "OPTIONAL";
  return "NONE";
}
