import type { WavjorActivityState } from "@/features/always-on-status/types";

/** Plain, honest, never alarming when healthy — Phase 11/23's copy discipline. */
export const ACTIVITY_STATE_LABEL: Record<WavjorActivityState, string> = {
  ACTIVE: "Wavjor active",
  DELAYED: "Update delayed",
  STALE: "Update significantly delayed",
  UNAVAILABLE: "Last check unavailable",
};
