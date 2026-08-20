/**
 * Master Brain — shadow-mode marker (§1.15).
 *
 * Every persisted Master Brain record carries this literal marker field.
 * It exists so a repository/query layer can assert
 * `record.mode === "SHADOW"` before returning anything, and so a future
 * cutover is a reviewable, greppable change (flip `SHADOW` to `LIVE` in
 * one place) rather than a silent behavior change discovered later.
 *
 * This phase never introduces `"LIVE"` as a real, reachable value — it
 * exists in the union only so the type system can express what a future
 * cutover would look like, and `assertShadowMode()` below fails loudly if
 * anything ever tries to construct a non-shadow record today.
 */
export type BrainStateMode = "SHADOW" | "LIVE";

export const CURRENT_MASTER_BRAIN_MODE: BrainStateMode = "SHADOW";

export function assertShadowMode(mode: BrainStateMode): void {
  if (mode !== "SHADOW") {
    throw new Error(
      `[master-brain/shadow] refusing to construct a non-SHADOW Master Brain record (mode="${mode}") — this phase is shadow-only.`,
    );
  }
}
