import type {
  HumanAction,
  HumanActionDecisionSnapshot,
  HumanActionThesisContext,
} from "@/features/human-action-engine/types";

/**
 * Decision Guidance V2 Phase 30/31/32 — action-level stability. Reuses
 * Evidence V2.2's own materiality gate (`thesis.health.materiality`) rather
 * than a second, independent noise threshold: a `MINOR` health delta since
 * the previous evaluation is, by definition, not a meaningful change, so a
 * raw policy flip on that same tick is held at the previous action —
 * preventing HOLD → REDUCE → HOLD → REDUCE every 10-minute periodic tick
 * (Phase 30's own example).
 *
 * A critical override (`criticalOverrideApplied`, Phase 32) always bypasses
 * this — safety-relevant information is never suppressed for stability's
 * sake, same discipline `evidence-engine/thesis-health.ts`'s own hysteresis
 * already applies to `ThesisHealthState`.
 *
 * Direct-jump validity (Phase 31: "avoid nonsensical direct jumps unless
 * critical evidence warrants them") is enforced structurally in
 * `action-policy.ts`'s own priority-ordered gates, not re-implemented here
 * — `CONSIDER_SELLING` is only ever reachable via the critical-override path
 * or a genuinely `WEAK` + deteriorating read, both of which already qualify
 * as "critical evidence."
 */

export function applyStability(
  rawAction: HumanAction,
  criticalOverrideApplied: boolean,
  thesis: HumanActionThesisContext,
  previous: HumanActionDecisionSnapshot | null,
): { action: HumanAction; stabilityHeld: boolean } {
  if (criticalOverrideApplied) return { action: rawAction, stabilityHeld: false };
  if (!previous) return { action: rawAction, stabilityHeld: false };
  if (rawAction === previous.action) return { action: rawAction, stabilityHeld: false };

  if (thesis.health.materiality === "MINOR") {
    return { action: previous.action, stabilityHeld: true };
  }

  return { action: rawAction, stabilityHeld: false };
}
