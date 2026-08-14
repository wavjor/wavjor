import type { ThesisState } from "@/features/thesis-lifecycle/types";
import type { ThesisHealth, ThesisHealthState } from "@/features/evidence-engine/health-types";

/**
 * Evidence Engine V2.2 Phase 41/42 — SHADOW MODE compatibility proof.
 *
 * DECISION: `computeThesisHealth()` runs SHADOW_ONLY, not INTEGRATED.
 * `thesis-lifecycle/interpreter.ts`'s `interpretThesisState()` is a
 * battle-tested, production-critical state machine with its own gate/
 * threshold discipline (`confirmation-gate.ts`) that every existing Radar
 * situation already passes through; this task's V2.2 model has entirely
 * different scoring math (family-weighted agreement vs. severity+evidence-
 * quality+cause-classification) and has NOT been validated against real
 * production situation history. Wiring it in as an authoritative input
 * risks silently reclassifying situations that already work correctly
 * today — exactly what Phase 41 asks to avoid. Accuracy over premature
 * integration (Phase 42).
 *
 * This module is the proof of DIRECTIONAL COMPATIBILITY the task asks for:
 * it never reads a live `ThesisSnapshot`, never writes anything, and is
 * called by nothing in production — only by tests/dev preview. It answers
 * "if we HAD wired this in, would it broadly agree with today's real
 * `ThesisState`?" without ever actually wiring it in.
 */

/** Which `ThesisHealthState`s a given `ThesisState` is broadly expected to correlate with — a loose compatibility band, not an exact equivalence (the two models measure genuinely different things: Thesis Lifecycle blends Radar's own severity/signal-strength; Thesis Health is purely evidence-agreement-driven). */
const COMPATIBLE_HEALTH_STATES: Record<ThesisState, ReadonlySet<ThesisHealthState>> = {
  EARLY_SETUP: new Set(["HEALTHY", "FRAGILE", "STRONG"]),
  CONFIRMING: new Set(["HEALTHY", "STRONG", "VERY_STRONG"]),
  CONFIRMED: new Set(["STRONG", "VERY_STRONG", "HEALTHY"]),
  WEAKENING: new Set(["FRAGILE", "WEAK", "HEALTHY"]),
  INVALIDATED: new Set(["INVALIDATING", "WEAK"]),
  RESOLVED: new Set(["HEALTHY", "STRONG", "VERY_STRONG", "FRAGILE", "WEAK", "INVALIDATING"]), // terminal — no directional claim
};

export type LifecycleShadowComparison = {
  thesisState: ThesisState;
  healthState: ThesisHealthState;
  /** True when `healthState` falls inside `thesisState`'s expected compatibility band. */
  directionallyCompatible: boolean;
  note: string;
};

export function compareWithThesisLifecycle(
  thesisState: ThesisState,
  health: ThesisHealth,
): LifecycleShadowComparison {
  const compatible = COMPATIBLE_HEALTH_STATES[thesisState].has(health.state);
  return {
    thesisState,
    healthState: health.state,
    directionallyCompatible: compatible,
    note: compatible
      ? `Thesis Health (${health.state}) is directionally consistent with the existing ${thesisState} thesis state.`
      : `Thesis Health (${health.state}) diverges from the existing ${thesisState} thesis state — shadow-only, no production behavior changed.`,
  };
}
