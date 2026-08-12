import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type {
  CauseClassification,
  CauseDirectionFit,
  CauseDriver,
  CauseEvidenceCoverage,
  CauseTemporalFit,
} from "@/features/cause-attribution/types";

/**
 * Phase 3F — explicit, gate-based classification. NEVER a single "score >
 * threshold" shortcut (Phase 3I: "The classification should be gate-based,
 * not simply: score > 80 = CONFIRMED_CATALYST") — every classification
 * above `CAUSE_UNKNOWN` requires its own named, documented conditions to
 * ALL hold. Evaluated strongest-first, falling down the ladder whenever a
 * gate isn't cleared — this function can only ever downgrade its own
 * candidate, never invent a stronger one it wasn't structurally offered.
 *
 * CORE TRUST PRINCIPLE, enforced structurally: `candidatePrimaryDriver` is
 * a candidate ONLY when the caller (`builder.ts`) already restricted it to
 * a catalyst-like driver type (see `driver-taxonomy.ts`) — a pure price/
 * momentum/sector/volume/volatility driver can never reach the
 * `CONFIRMED_CATALYST`/`LIKELY_DRIVER` gates below no matter how strong its
 * own score is, because it is never even offered as `candidatePrimaryDriver`
 * in the first place (Phase 3F: "Do not allow pure price/momentum/sector
 * evidence alone to become CONFIRMED_CATALYST").
 */

export type ClassificationInput = {
  /** The single strongest CATALYST-LIKE driver this situation has, or `null` if none exists — never a supporting-type driver (see this file's own doc comment). */
  candidatePrimaryDriver: CauseDriver | null;
  /** Total number of real (non-simulated, evidentiary-provenance) drivers of ANY type — catalyst-like or supporting — feeding this situation's cause case. */
  liveDriverCount: number;
  directionFit: CauseDirectionFit;
  evidenceCoverage: CauseEvidenceCoverage;
  contradictionCount: number;
  /** Whether ANY real (non-simulated, evidentiary) evidence exists at all — the absolute floor below which only `CAUSE_UNKNOWN` is honest. */
  hasAnyLiveEvidence: boolean;
};

export type ClassificationResult = {
  classification: CauseClassification;
  reasonCodes: string[];
};

function candidateQualifies(driver: CauseDriver | null): driver is CauseDriver {
  return (
    driver !== null &&
    driver.isCatalystLike &&
    !driver.isSimulated &&
    isEvidentiaryProvenance(driver.provenance)
  );
}

const STRONG_OR_MODERATE: ReadonlySet<CauseTemporalFit> = new Set(["STRONG", "MODERATE"]);

export function classifyCause(input: ClassificationInput): ClassificationResult {
  const reasonCodes: string[] = [];

  // The absolute floor: no real evidence at all is always CAUSE_UNKNOWN,
  // regardless of anything else.
  if (!input.hasAnyLiveEvidence) {
    reasonCodes.push("gate:no-live-evidence");
    return { classification: "CAUSE_UNKNOWN", reasonCodes };
  }

  const candidate = input.candidatePrimaryDriver;
  if (candidateQualifies(candidate)) {
    // CONFIRMED_CATALYST — the very high evidence bar (Phase 3F): real
    // catalyst-like event, strong temporal fit, aligned direction, zero
    // contradictions, sufficient coverage. All five must hold.
    if (
      candidate.temporalFit === "STRONG" &&
      input.directionFit === "ALIGNED" &&
      input.contradictionCount === 0 &&
      input.evidenceCoverage !== "LOW"
    ) {
      reasonCodes.push("gate:confirmed-catalyst-cleared");
      return { classification: "CONFIRMED_CATALYST", reasonCodes };
    }
    reasonCodes.push("gate:confirmed-catalyst-not-cleared");

    // LIKELY_DRIVER — good but not definitive timing, aligned direction,
    // no direction-level contradiction. A real catalyst that just can't
    // clear the CONFIRMED bar (e.g. daily-granularity timing can only
    // place it MODERATE, not STRONG).
    if (STRONG_OR_MODERATE.has(candidate.temporalFit) && input.directionFit === "ALIGNED") {
      reasonCodes.push("gate:likely-driver-cleared");
      return { classification: "LIKELY_DRIVER", reasonCodes };
    }
    reasonCodes.push("gate:likely-driver-not-cleared");
  } else {
    reasonCodes.push("gate:no-qualifying-catalyst-like-driver");
  }

  // CONTRIBUTING_FACTORS — multiple real, non-contradictory factors align,
  // but no single catalyst can responsibly be named as THE driver (Phase
  // 3F/3N: never force a primary causal event onto a multi-factor move).
  if (input.liveDriverCount >= 2 && input.directionFit !== "CONTRADICTORY") {
    reasonCodes.push("gate:contributing-factors-cleared");
    return { classification: "CONTRIBUTING_FACTORS", reasonCodes };
  }
  reasonCodes.push("gate:contributing-factors-not-cleared");

  reasonCodes.push("gate:insufficient-evidence-for-attribution");
  return { classification: "CAUSE_UNKNOWN", reasonCodes };
}
