import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type { MarketFactWindow } from "@/features/market-intelligence/types";
import type { FusedSituationType } from "@/features/intelligence-fusion/types";
import { weightForRef } from "@/features/signal-engine/direction";
import type {
  SignalEvidenceRef,
  SignalMarketDirection,
  SignalReviewGuidance,
  SignalTimeHorizon,
} from "@/features/signal-engine/types";

/**
 * Time horizon + review guidance — both deterministic, both derived only
 * from evidence the signal actually has.
 *
 * Horizon comes from the DOMINANT supporting situation (highest vote
 * weight, ties broken by situation id):
 * - movement-anchored situations map their own window onto the horizon
 *   (5D→VERY_SHORT, 20D→SHORT, 60D→MEDIUM, 120D→LONG — 120 trading days
 *   ≈ 6 months),
 * - COMPANY_EVENT situations map to SHORT (an event's market digestion
 *   plays out over weeks — a deterministic constant, not a prediction),
 * - MACRO_SHIFT situations map to MEDIUM (regime effects unfold over
 *   months).
 * No basis → UNKNOWN, honestly — never a guessed default.
 *
 * Review guidance never fabricates an exit date: an exact `reviewAt` only
 * ever comes from a VERIFIED live event's own future `effectiveAt` already
 * present in evidence; otherwise it is `evaluatedAt` plus the horizon's
 * deterministic review interval.
 */

export const WINDOW_HORIZON: Record<MarketFactWindow, SignalTimeHorizon> = {
  "5D": "VERY_SHORT",
  "20D": "SHORT",
  "60D": "MEDIUM",
  "120D": "LONG",
};

const TYPE_HORIZON: Partial<Record<FusedSituationType, SignalTimeHorizon>> = {
  COMPANY_EVENT: "SHORT",
  MACRO_SHIFT: "MEDIUM",
};

export const REVIEW_AFTER_DAYS_BY_HORIZON: Record<SignalTimeHorizon, number> = {
  VERY_SHORT: 2,
  SHORT: 7,
  MEDIUM: 30,
  LONG: 90,
  /** Conservative short interval when the horizon itself is unknown. */
  UNKNOWN: 7,
};

export function computeTimeHorizon(
  refs: SignalEvidenceRef[],
  direction: SignalMarketDirection,
): { timeHorizon: SignalTimeHorizon; reasons: string[] } {
  if (direction === "INSUFFICIENT_EVIDENCE") {
    return { timeHorizon: "UNKNOWN", reasons: ["horizon:insufficient-evidence"] };
  }

  const supporting = refs.filter((ref) => ref.supportStatus === "SUPPORTING");
  const dominant = supporting.reduce<SignalEvidenceRef | null>((best, ref) => {
    if (!best) return ref;
    const delta = weightForRef(ref) - weightForRef(best);
    if (delta > 0) return ref;
    if (delta === 0 && ref.refId.localeCompare(best.refId) < 0) return ref;
    return best;
  }, null);

  if (!dominant) {
    return { timeHorizon: "UNKNOWN", reasons: ["horizon:no-supporting-evidence"] };
  }

  if (dominant.window) {
    return {
      timeHorizon: WINDOW_HORIZON[dominant.window],
      reasons: [`horizon:anchor-window=${dominant.window}`, `horizon:anchor-ref=${dominant.refId}`],
    };
  }

  const typeHorizon = TYPE_HORIZON[dominant.situationType];
  if (typeHorizon) {
    return {
      timeHorizon: typeHorizon,
      reasons: [
        `horizon:anchor-situation-type=${dominant.situationType}`,
        `horizon:anchor-ref=${dominant.refId}`,
      ],
    };
  }

  return { timeHorizon: "UNKNOWN", reasons: ["horizon:no-horizon-basis-in-evidence"] };
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * The earliest verified future catalyst in evidence: a SUPPORTING,
 * evidentiary, non-simulated COMPANY_EVENT situation whose own
 * `effectiveAt` parses to a time strictly after `evaluatedAt`. Only such a
 * date may ever become an exact `reviewAt` — mock/simulated events are
 * already excluded from SUPPORTING by `evidence.ts`, and this re-checks
 * provenance anyway (belt and braces).
 */
function findVerifiedCatalyst(
  refs: SignalEvidenceRef[],
  evaluatedAtMs: number,
): { ref: SignalEvidenceRef; effectiveAtMs: number } | null {
  let earliest: { ref: SignalEvidenceRef; effectiveAtMs: number } | null = null;
  for (const ref of refs) {
    if (ref.supportStatus !== "SUPPORTING") continue;
    if (ref.situationType !== "COMPANY_EVENT") continue;
    if (!isEvidentiaryProvenance(ref.provenance) || ref.isSimulated) continue;
    const effectiveAtMs = Date.parse(ref.effectiveAt);
    if (Number.isNaN(effectiveAtMs) || effectiveAtMs <= evaluatedAtMs) continue;
    if (
      !earliest ||
      effectiveAtMs < earliest.effectiveAtMs ||
      (effectiveAtMs === earliest.effectiveAtMs && ref.refId.localeCompare(earliest.ref.refId) < 0)
    ) {
      earliest = { ref, effectiveAtMs };
    }
  }
  return earliest;
}

export function computeReviewGuidance(
  timeHorizon: SignalTimeHorizon,
  refs: SignalEvidenceRef[],
  direction: SignalMarketDirection,
  evaluatedAt: string,
): SignalReviewGuidance {
  if (direction === "INSUFFICIENT_EVIDENCE") {
    return {
      reviewAfterDays: null,
      reviewAt: null,
      basis: "NONE",
      catalystRefId: null,
      reasons: ["review:no-review-for-insufficient-evidence"],
    };
  }

  const evaluatedAtMs = Date.parse(evaluatedAt);
  if (Number.isNaN(evaluatedAtMs)) {
    // Cannot compute a deterministic date from an unparseable clock — fail
    // closed to no guidance rather than fabricate one.
    return {
      reviewAfterDays: null,
      reviewAt: null,
      basis: "NONE",
      catalystRefId: null,
      reasons: ["review:evaluated-at-unparseable"],
    };
  }

  const catalyst = findVerifiedCatalyst(refs, evaluatedAtMs);
  if (catalyst) {
    const days = Math.ceil((catalyst.effectiveAtMs - evaluatedAtMs) / MS_PER_DAY);
    return {
      reviewAfterDays: days,
      reviewAt: new Date(catalyst.effectiveAtMs).toISOString(),
      basis: "VERIFIED_EVENT_DATE",
      catalystRefId: catalyst.ref.refId,
      reasons: [
        `review:verified-event-date=${catalyst.ref.refId}`,
        "review:review-earlier-if-invalidation-triggered",
      ],
    };
  }

  const days = REVIEW_AFTER_DAYS_BY_HORIZON[timeHorizon];
  return {
    reviewAfterDays: days,
    reviewAt: new Date(evaluatedAtMs + days * MS_PER_DAY).toISOString(),
    basis: "HORIZON_DEFAULT",
    catalystRefId: null,
    reasons: [
      `review:horizon-default-days=${days}`,
      "review:review-earlier-if-invalidation-triggered",
    ],
  };
}
