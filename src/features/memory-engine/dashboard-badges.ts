import type { NoveltyStatus } from "@/features/memory-engine/novelty";
import type { RecurrenceInfo } from "@/features/memory-engine/recurrence";

/**
 * Sprint 2 (Phase 3C) — the closed set of badges a Dashboard/Ask Wavjor
 * caller may attach to a finding. Every value here is derived exclusively
 * from `MemoryContext` (`novelty.ts`'s `NoveltyStatus`, `recurrence.ts`'s
 * `RecurrenceInfo`, and a caller-supplied "does live PRIOR_RESEARCH memory
 * exist for this finding" flag) — never from an `AiProvider`. This module
 * has no I/O and no dependency on `write-policy.ts`/`read-policy.ts`/
 * `in-memory-repository.ts`/`dedup.ts`/`conflict.ts`, matching
 * `orchestrator.ts`'s "only two production entry points" boundary.
 */
export type MemoryBadge =
  | "NEW"
  | "RECURRING"
  | "CHANGED"
  | "RESOLVED"
  | "PREVIOUSLY_RESEARCHED"
  | "RECENTLY_CHANGED"
  | "IMPROVED"
  | "WORSENING";

export type MemoryBadgeInput = {
  novelty: NoveltyStatus;
  recurrence: RecurrenceInfo | null;
  /** Whether a live PRIOR_RESEARCH memory record names this finding in its `relatedFindingIds` — never derived from the Research Engine's own cache directly (that would break the "badges come from MemoryContext only" rule). */
  hasResearchMemory: boolean;
};

/**
 * A finding can carry more than one badge at once (e.g. a worsening trend
 * that Wavjor has also already researched) — this always returns an array,
 * never a single "primary" badge, so a caller decides its own display
 * priority. Order is deterministic: the novelty-derived badge first (at
 * most one of NEW/RECURRING/CHANGED/RESOLVED — the four are mutually
 * exclusive, mirroring `NoveltyStatus`), then trend badges
 * (IMPROVED/WORSENING), then PREVIOUSLY_RESEARCHED last.
 *
 * `CHANGED` and `RECENTLY_CHANGED` are deliberately not synonyms: `CHANGED`
 * is the structural fact ("this finding's payload differs from what Memory
 * last observed"); `RECENTLY_CHANGED` is the suppression-facing signal that
 * a change is why this finding's prominence just reset to full (see
 * `suppression.ts`'s "trend changed direction" reset) — every `CHANGED`
 * finding is also `RECENTLY_CHANGED` by construction, but a caller that only
 * cares about "should this look freshly-important" can key off the latter
 * alone without caring whether the underlying cause was a payload diff.
 */
export function deriveMemoryBadges(input: MemoryBadgeInput): MemoryBadge[] {
  const badges: MemoryBadge[] = [];

  switch (input.novelty) {
    case "NEW":
      badges.push("NEW");
      break;
    case "RECURRING":
      badges.push("RECURRING");
      break;
    case "CHANGED":
      badges.push("CHANGED");
      badges.push("RECENTLY_CHANGED");
      break;
    case "RESOLVED":
      badges.push("RESOLVED");
      break;
    case "UNKNOWN":
      break;
    default: {
      const exhaustive: never = input.novelty;
      throw new Error(`Unknown novelty status: ${JSON.stringify(exhaustive)}`);
    }
  }

  if (input.recurrence?.trend === "worsening") badges.push("WORSENING");
  if (input.recurrence?.trend === "improving") badges.push("IMPROVED");

  if (input.hasResearchMemory) badges.push("PREVIOUSLY_RESEARCHED");

  return badges;
}

const BADGE_LABEL: Record<MemoryBadge, string> = {
  NEW: "New",
  RECURRING: "Recurring",
  CHANGED: "Changed",
  RESOLVED: "Resolved",
  PREVIOUSLY_RESEARCHED: "Previously researched",
  RECENTLY_CHANGED: "Recently changed",
  IMPROVED: "Improved",
  WORSENING: "Worsening",
};

export function memoryBadgeLabel(badge: MemoryBadge): string {
  return BADGE_LABEL[badge];
}

/**
 * One short, deterministic sentence summarizing a finding's memory state —
 * safe for direct display (the Dashboard drawer) or for folding into
 * `CompressedMemoryContext`-style prose. Never fabricates a number: `count`
 * is only ever rendered when it's a real, already-known
 * `RecurrenceInfo.occurrenceCount`. Returns `null` when there's nothing
 * memory-related worth saying (no badges at all) — an honest "nothing to
 * add," not an empty string a caller would have to filter out itself.
 */
export function describeMemoryBadges(
  badges: MemoryBadge[],
  occurrenceCount: number | null,
): string | null {
  if (badges.length === 0) return null;

  if (badges.includes("RESOLVED")) {
    return "This was previously flagged and no longer appears.";
  }
  if (badges.includes("NEW")) {
    return "This is new — Wavjor hasn't flagged it before.";
  }

  const sentences: string[] = [];
  if (badges.includes("CHANGED")) {
    sentences.push("This finding has changed since Wavjor last observed it.");
  } else if (badges.includes("RECURRING")) {
    sentences.push(
      occurrenceCount && occurrenceCount > 1
        ? `This is a recurring finding — Wavjor has observed it ${occurrenceCount} times.`
        : "This is a recurring finding.",
    );
  }
  if (badges.includes("WORSENING")) sentences.push("It has been getting worse.");
  if (badges.includes("IMPROVED")) sentences.push("It has been improving.");
  if (badges.includes("PREVIOUSLY_RESEARCHED")) {
    sentences.push("Wavjor has already researched this.");
  }

  return sentences.length > 0 ? sentences.join(" ") : null;
}
