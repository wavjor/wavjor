/**
 * A small, deterministic, dependency-free string hash (djb2 variant) —
 * deliberately not `node:crypto`, so this module stays safe to import from
 * any runtime (Node, Edge, or a future client boundary) without a bundler
 * surprise — the same "don't assume a Node-only API is universally
 * available" lesson this codebase already learned with `middleware.ts`'s
 * Edge-runtime-only `updateSession()` path. Not cryptographic; only needs
 * to be stable and low-collision, which is all every caller in this feature
 * (the Planner's cache fingerprint, the Normalizer's evidence ids/content
 * fingerprints) needs from it. Extracted from `planner.ts` (Phase 2A) into
 * its own module so the Normalizer/Dedup Engine (Phase 2B) can reuse the
 * exact same algorithm instead of a second copy.
 */
export function hashString(value: string): string {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 33) ^ value.charCodeAt(index);
  }
  return (hash >>> 0).toString(16);
}
