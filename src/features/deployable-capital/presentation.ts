import type { DeployableCapitalContext } from "@/features/deployable-capital/types";

/**
 * Cash / Deployable Capital V1 Phase 24/25 — the ONE deterministic mapping
 * from a `DeployableCapitalContext` to what the Dashboard's compact
 * "Available to invest" metric shows. Zero and unknown must never look the
 * same: `NOT_SET` is the honest state whenever there's no real figure to
 * show (`UNKNOWN`/`PARTIAL`, or a context that was never even loaded) —
 * never rendered as "$0".
 */
export type DeployableCapitalDashboardDisplay = {
  status: "SET" | "NOT_SET";
  amount: number | null;
  /** A short caution caption (e.g. staleness) — `null` when nothing needs flagging. */
  caption: string | null;
};

export function buildDeployableCapitalDashboardDisplay(
  context: DeployableCapitalContext | null | undefined,
): DeployableCapitalDashboardDisplay {
  if (!context || context.deployableCapital === null) {
    return { status: "NOT_SET", amount: null, caption: null };
  }
  return {
    status: "SET",
    amount: context.deployableCapital,
    caption: context.status === "STALE" ? "Not updated recently" : null,
  };
}
