/**
 * Master Brain — point-in-time semantics (§1.11).
 *
 * Distinguishes, wherever a source genuinely supports it:
 * - `effectiveAt`  — when the fact/event was true in the world.
 * - `ingestedAt`   — when Wavjor learned/observed it.
 * - `evaluatedAt`  — when a Brain state was computed from what was known
 *   at that point.
 *
 * Any field this app's real sources don't provide MUST be `null` — never
 * fabricated. Required for future Decision Replay/Learning: replaying "what
 * did Wavjor know as of time T" only works if ingestedAt/evaluatedAt are
 * honest, not backfilled guesses.
 */
export type PointInTime = {
  /** `null` when the source genuinely doesn't carry a real-world effective time (e.g. a technical indicator has no distinct "effective" moment separate from its observation). */
  effectiveAt: string | null;
  ingestedAt: string;
  evaluatedAt: string;
};

/** `effectiveAt` known and strictly before `evaluatedAt` — the case Decision Replay can trust for "what was true then". `false` whenever `effectiveAt` is null (nothing to compare) or inverted (never trusted, even if a source claims it — see the guard). */
export function isReplaySafe(point: PointInTime): boolean {
  if (!point.effectiveAt) return false;
  const effectiveMs = Date.parse(point.effectiveAt);
  const evaluatedMs = Date.parse(point.evaluatedAt);
  if (!Number.isFinite(effectiveMs) || !Number.isFinite(evaluatedMs)) return false;
  return effectiveMs <= evaluatedMs;
}
