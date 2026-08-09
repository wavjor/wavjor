import type { FusedSituation } from "@/features/intelligence-fusion/types";

/**
 * Situation identity + dedup — the "ONE REAL SITUATION = ONE RADAR
 * SITUATION" rule, implemented deterministically on top of Fusion's own
 * per-real-situation dedup identity (`subjectKey`). No semantic/LLM
 * similarity, no embeddings: identity is a pure function of upstream
 * deterministic fields, so it is stable across ordinary rescans and
 * byte-identical for identical inputs.
 *
 * Canonical keys, per situation type:
 * - COMPANY_EVENT → `event:<subjectKey>` — 5D's event id inside the
 *   subjectKey is already stable per real situation (same earnings report
 *   always produces the same id; a lawsuit is a different event → a
 *   different Radar situation).
 * - ASSET_MOVE → `asset-move:<SYMBOL>:<direction>` — WINDOW-INVARIANT:
 *   Fusion anchors on the shortest classified window, which can shift
 *   between scans (5D → 20D) without the underlying move being a new
 *   development; direction IS part of identity because "AAPL weakness" and
 *   "AAPL strength" are different real situations (an opposite-direction
 *   counterpart is contradiction evidence, see `lifecycle.ts`).
 * - SECTOR_MOVE / MARKET_MOVE → window-stripped subjectKey + direction,
 *   same reasoning.
 * - MACRO_SHIFT → `macro:<subjectKey>` — the subjectKey carries indicator +
 *   effective date, and a new print of the same indicator IS a new
 *   development, so the date stays in the identity.
 * - UNKNOWN → `unknown:<subjectKey>` — cannot be proven to be the same as
 *   anything else, so it stays itself (trust > aggressive dedup).
 *
 * Cross-domain merging (price move + sector context + event + Signal change
 * as ONE situation) is exactly the merging Fusion has already proven safe —
 * a movement absorbed into an event situation arrives here as one
 * `FusedSituation` and therefore one identity. Radar deliberately performs
 * NO additional merging: evidence that upstream could not safely attribute
 * to the same development stays separate.
 */

/** Strips the trailing `:<window>` Fusion appends to movement subject keys, so a 5D→20D anchor shift can't fork identity. */
function windowInvariantSubjectKey(situation: FusedSituation): string {
  if (situation.window && situation.subjectKey.endsWith(`:${situation.window}`)) {
    return situation.subjectKey.slice(0, -(situation.window.length + 1));
  }
  return situation.subjectKey;
}

export function canonicalIdentityKey(situation: FusedSituation): string {
  switch (situation.situationType) {
    case "COMPANY_EVENT":
      return `event:${situation.subjectKey}`;
    case "ASSET_MOVE":
      return `asset-move:${(situation.primaryEntity ?? "unknown").toUpperCase()}:${situation.direction}`;
    case "SECTOR_MOVE":
      return `sector-move:${windowInvariantSubjectKey(situation)}:${situation.direction}`;
    case "MARKET_MOVE":
      return `market-move:${windowInvariantSubjectKey(situation)}:${situation.direction}`;
    case "MACRO_SHIFT":
      return `macro:${situation.subjectKey}`;
    case "UNKNOWN":
      return `unknown:${situation.subjectKey}`;
    default: {
      const exhaustive: never = situation.situationType;
      throw new Error(`Unknown situation type: ${JSON.stringify(exhaustive)}`);
    }
  }
}

export function radarSituationIdFor(identityKey: string): string {
  return `radar:${identityKey}`;
}

const DIRECTIONAL_MOVE_PREFIXES = ["asset-move:", "sector-move:", "market-move:"];
const OPPOSITE_DIRECTION: Record<string, string> = {
  POSITIVE: "NEGATIVE",
  NEGATIVE: "POSITIVE",
};

/**
 * The identity a live OPPOSITE-direction development of the same underlying
 * subject would carry — `null` for non-directional identities (events,
 * macro, mixed/unknown moves). Used by `lifecycle.ts` to detect genuine
 * contradiction (INVALIDATED), which is the only absence-time transition
 * besides deterministic evidence expiry.
 */
export function opposedIdentityKey(identityKey: string): string | null {
  for (const prefix of DIRECTIONAL_MOVE_PREFIXES) {
    if (!identityKey.startsWith(prefix)) continue;
    const lastColon = identityKey.lastIndexOf(":");
    const direction = identityKey.slice(lastColon + 1);
    const opposite = OPPOSITE_DIRECTION[direction];
    if (!opposite) return null;
    return `${identityKey.slice(0, lastColon)}:${opposite}`;
  }
  return null;
}

/**
 * Groups this run's fused situations by canonical identity, deterministically
 * ordered (identities sorted; members sorted by situation id). Multiple
 * members for one identity happen when e.g. the same window-invariant move
 * appears twice — they update ONE situation, never duplicates.
 */
export function groupSituationsByIdentity(
  situations: FusedSituation[],
): Map<string, FusedSituation[]> {
  const groups = new Map<string, FusedSituation[]>();
  for (const situation of situations) {
    const key = canonicalIdentityKey(situation);
    const members = groups.get(key) ?? [];
    members.push(situation);
    groups.set(key, members);
  }
  const sorted = new Map<string, FusedSituation[]>();
  for (const key of Array.from(groups.keys()).sort()) {
    sorted.set(
      key,
      (groups.get(key) ?? []).slice().sort((a, b) => a.id.localeCompare(b.id)),
    );
  }
  return sorted;
}
