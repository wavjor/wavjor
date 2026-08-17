import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type { EvidenceItem } from "@/features/evidence-engine/types";
import type { ThesisHealth } from "@/features/evidence-engine/health-types";

/**
 * Ultimate Pass Part 4 §7 — News Thesis Integration's classification step.
 * Deliberately NOT a new evidence pipeline: `computeThesisHealth()` already
 * runs live in production (`human-action-engine/from-radar-situation.ts`)
 * over a bundle that already includes real NEWS_CATALYST items (Cause
 * Attribution's `EARNINGS`/`GUIDANCE`/`REGULATORY`/`LEGAL`/`M_AND_A`/
 * `COMPANY_EVENT_OTHER` drivers, mapped by `adapters/cause-driver-evidence.ts`).
 * This module answers one narrower, previously-unanswered question: for
 * ONE specific NEWS_CATALYST item, what did it actually do to the thesis —
 * classified against the vocabulary the task asks for, computed only from
 * fields `computeThesisHealth()` and the item itself already established
 * (never a second, independent judgment).
 *
 * "Weak evidence must not rewrite the thesis" (the task's own instruction)
 * is enforced structurally, not by a threshold I invented: non-evidentiary
 * provenance, a simulated item, or an unclassifiable direction all fall
 * through to INSUFFICIENT_EVIDENCE before any SUPPORTING/WEAKENING/
 * INVALIDATING branch is even considered.
 */
export type NewsThesisRelation =
  | "THESIS_SUPPORTING"
  | "THESIS_WEAKENING"
  | "THESIS_INVALIDATING"
  | "NEUTRAL"
  | "INSUFFICIENT_EVIDENCE";

export function classifyNewsThesisRelation(item: EvidenceItem, health: ThesisHealth): NewsThesisRelation {
  if (item.family !== "NEWS_CATALYST") {
    throw new Error(`classifyNewsThesisRelation: expected a NEWS_CATALYST item, got ${item.family}`);
  }

  if (!isEvidentiaryProvenance(item.provenance) || item.isSimulated) return "INSUFFICIENT_EVIDENCE";
  if (item.direction === "UNKNOWN") return "INSUFFICIENT_EVIDENCE";
  if (item.direction === "NEUTRAL") return "NEUTRAL";
  if (item.strength.band === "VERY_WEAK" || item.strength.band === "WEAK") return "NEUTRAL";

  if (item.direction === "SUPPORTIVE") return "THESIS_SUPPORTING";

  // CONTRADICTORY: reuse the EXACT critical-contradiction determination
  // `computeThesisHealth()` already made for this family (the same rule
  // that flips `ThesisHealth.state` to "INVALIDATING") — never a second,
  // independent severity judgment computed here.
  return health.criticalContradictions.includes("NEWS_CATALYST") ? "THESIS_INVALIDATING" : "THESIS_WEAKENING";
}
