/**
 * Master Brain — versioning contract (§1.12).
 *
 * Applies to NEW Master Brain/shadow states only — this phase does not
 * retrofit fake version numbers onto existing production rows
 * (`decision_snapshots`/`signal_states`/`radar_situations` already have
 * their own real, unrelated version fields; this module never touches
 * them).
 */
export type VersionedState = {
  /** The shape/contract version of this state type itself (bump on a breaking field change). */
  schemaVersion: number;
  /** The engine/module that computed this state, and its own version — e.g. `{ engine: "master-brain.global.setup-state-adapter", version: 1 }`. */
  engine: string;
  engineVersion: number;
  evaluatedAt: string;
  /** Stable ids of the upstream states this was computed from — traceability without a copied payload. */
  sourceStateIds: string[];
  /** The id of the state this one supersedes, if any — `null` for the first evaluation of an entity. */
  supersedesStateId: string | null;
};
