/**
 * Master Brain — material-change contract (§1.13).
 *
 * Reuses the conceptual principle already proven in
 * `features/decision-tracking/transition.ts` (`DecisionTransition.material`
 * — a no-op re-evaluation never appends a user-visible history event) —
 * this module does NOT modify that file or its materiality logic. It only
 * gives the SAME principle a generic, reusable contract so a new Master
 * Brain state type doesn't have to reinvent "evaluation happened" vs
 * "something the user should be told about changed".
 */

export type MaterialChangeEvaluation<TState> = {
  previous: TState | null;
  next: TState;
  /** `false` for the very first evaluation of an entity — that's a creation, not a "change" (mirrors `decision-tracking`'s own `INITIAL_STATE` handling, never fabricated as a from-nothing transition). */
  changed: boolean;
  /** `true` only when `changed` and the change clears whatever materiality bar this state type defines — an evaluation can run (and be persisted as the new current state) without ever being material enough for a user-visible event. */
  material: boolean;
  reasonCodes: string[];
};

/**
 * Generic helper: given a previous/next state and a same-typed equality
 * check plus a materiality predicate, produce the evaluation record above.
 * Deliberately generic and tiny — callers supply their own domain equality/
 * materiality logic (e.g. a future `SetupState` comparator), this module
 * does not know what "material" means for any specific state type.
 */
export function evaluateMaterialChange<TState>(params: {
  previous: TState | null;
  next: TState;
  isEqual: (a: TState, b: TState) => boolean;
  isMaterial: (previous: TState, next: TState) => boolean;
  reasonCodesIfMaterial: string[];
}): MaterialChangeEvaluation<TState> {
  const { previous, next, isEqual, isMaterial, reasonCodesIfMaterial } = params;

  if (!previous) {
    return {
      previous: null,
      next,
      changed: false,
      material: false,
      reasonCodes: ["initial-state"],
    };
  }

  const changed = !isEqual(previous, next);
  if (!changed) {
    return { previous, next, changed: false, material: false, reasonCodes: [] };
  }

  const material = isMaterial(previous, next);
  return {
    previous,
    next,
    changed: true,
    material,
    reasonCodes: material ? reasonCodesIfMaterial : [],
  };
}
