import type { PersonalRelevanceAssessment } from "@/features/personal-relevance/types";
import type { DecisionUserProfile } from "@/features/investment-profile/types";
import { deriveFreshness } from "@/features/evidence-engine/decay-policy";
import { deriveReliability } from "@/features/evidence-engine/reliability";
import { strengthFromScore } from "@/features/evidence-engine/strength";
import type { EvidenceDirection, EvidenceItem } from "@/features/evidence-engine/types";

/**
 * Evidence Engine V2.1 Phase 20 — `PORTFOLIO_PERSONAL` evidence. This family
 * answers "why does this matter to THIS user," never market truth (Phase 20's
 * explicit rule: "A bad personal fit does not make a market setup
 * objectively weak"). Direction here means SUITABILITY, not price
 * direction: `SUPPORTIVE` = this fits the user well, `CONTRADICTORY` = a
 * real mismatch worth surfacing, `NEUTRAL` = purely informational (e.g.
 * ownership status alone, with no favorable/unfavorable read).
 *
 * Built from `PersonalRelevanceAssessment` (already attached per-situation
 * to every `RadarSituationRecord.personalRelevance` in production — same
 * "adapt what's already computed" discipline as `cause-driver-evidence.ts`)
 * plus an optional `DecisionUserProfile` for richer context (concentration
 * comfort, loss tolerance) when the caller has one. Reliability is always
 * `HIGH` for this family — it's the user's own real holdings/stated
 * preferences, never a secondary or uncorroborated read.
 */

const OWNERSHIP_STRENGTH_SCORE = 50; // informational, not a for/against argument on its own
const ALIGNMENT_STRENGTH_SCORE = 70;
const MISALIGNMENT_STRENGTH_SCORE = 70;

function ownershipItem(
  assessment: PersonalRelevanceAssessment,
  assetSymbol: string | null,
  now: string,
): EvidenceItem {
  const reliability = deriveReliability("PORTFOLIO_CONTEXT", "LIVE");
  const summary = assessment.isHeld
    ? `You hold this — ${assessment.portfolioWeightPercent.toFixed(1)}% of your portfolio.`
    : assessment.isWatchlisted
      ? "You're watching this, but don't currently hold it."
      : "You don't currently hold or watch this.";

  return {
    id: `evidence:PORTFOLIO_PERSONAL:ownership:${assetSymbol ?? "na"}`,
    family: "PORTFOLIO_PERSONAL",
    kind: "ownership",
    scope: "PERSONAL",
    assetSymbol,
    direction: "NEUTRAL",
    strength: strengthFromScore(OWNERSHIP_STRENGTH_SCORE),
    reliability,
    freshness: deriveFreshness({ family: "PORTFOLIO_PERSONAL", observedAt: now, now }),
    observedAt: now,
    source: { type: "PORTFOLIO_CONTEXT", name: "Your portfolio & watchlist", refId: null, url: null },
    provenance: "LIVE",
    isSimulated: false,
    title: "Ownership",
    summary,
    rawMetric: assessment.isHeld ? assessment.portfolioWeightPercent : null,
    normalizedValue: null,
    timeframe: null,
    expiresAt: null,
    metadata: { isHeld: assessment.isHeld, isWatchlisted: assessment.isWatchlisted },
  };
}

function alignmentItem(params: {
  kind: "risk_alignment" | "horizon_alignment" | "concentration_fit";
  title: string;
  direction: EvidenceDirection;
  summary: string;
  assetSymbol: string | null;
  now: string;
}): EvidenceItem {
  const score =
    params.direction === "CONTRADICTORY" ? MISALIGNMENT_STRENGTH_SCORE : ALIGNMENT_STRENGTH_SCORE;
  return {
    id: `evidence:PORTFOLIO_PERSONAL:${params.kind}:${params.assetSymbol ?? "na"}`,
    family: "PORTFOLIO_PERSONAL",
    kind: params.kind,
    scope: "PERSONAL",
    assetSymbol: params.assetSymbol,
    direction: params.direction,
    strength: strengthFromScore(score),
    reliability: deriveReliability("USER_PROFILE", "LIVE"),
    freshness: deriveFreshness({ family: "PORTFOLIO_PERSONAL", observedAt: params.now, now: params.now }),
    observedAt: params.now,
    source: { type: "USER_PROFILE", name: "Your Wavjor investment profile", refId: null, url: null },
    provenance: "LIVE",
    isSimulated: false,
    title: params.title,
    summary: params.summary,
    rawMetric: null,
    normalizedValue: null,
    timeframe: null,
    expiresAt: null,
    metadata: {},
  };
}

export function fromPersonalContext(
  assessment: PersonalRelevanceAssessment,
  assetSymbol: string | null,
  now: string,
  decisionProfile?: DecisionUserProfile | null,
): EvidenceItem[] {
  const items: EvidenceItem[] = [ownershipItem(assessment, assetSymbol, now)];

  if (assessment.riskAlignment !== "UNKNOWN") {
    items.push(
      alignmentItem({
        kind: "risk_alignment",
        title: "Risk fit",
        direction: assessment.riskAlignment === "ALIGNED" ? "SUPPORTIVE" : "CONTRADICTORY",
        summary:
          assessment.riskAlignment === "ALIGNED"
            ? "This fits your stated risk tolerance."
            : "This doesn't fit your stated risk tolerance.",
        assetSymbol,
        now,
      }),
    );
  }

  if (assessment.horizonAlignment !== "UNKNOWN") {
    items.push(
      alignmentItem({
        kind: "horizon_alignment",
        title: "Horizon fit",
        direction: assessment.horizonAlignment === "ALIGNED" ? "SUPPORTIVE" : "CONTRADICTORY",
        summary:
          assessment.horizonAlignment === "ALIGNED"
            ? "This fits your stated investment horizon."
            : "This doesn't fit your stated investment horizon.",
        assetSymbol,
        now,
      }),
    );
  }

  if (decisionProfile?.concentrationTolerance && assessment.isHeld) {
    const isConcentrated = assessment.portfolioWeightPercent >= 25;
    const comfortableWithConcentration = decisionProfile.concentrationTolerance === "CONCENTRATED";
    if (isConcentrated && !comfortableWithConcentration) {
      items.push(
        alignmentItem({
          kind: "concentration_fit",
          title: "Concentration",
          direction: "CONTRADICTORY",
          summary: `This is ${assessment.portfolioWeightPercent.toFixed(1)}% of your portfolio — more concentrated than you said you're comfortable with.`,
          assetSymbol,
          now,
        }),
      );
    }
  }

  return items;
}
