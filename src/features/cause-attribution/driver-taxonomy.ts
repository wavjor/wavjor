import type { FinancialEventType } from "@/features/event-intelligence/types";
import type { CauseDriverType } from "@/features/cause-attribution/types";

/**
 * Phase 3B/3G — deterministic driver-type resolution. Reuses
 * `event-intelligence`'s own `FinancialEventType` taxonomy directly for
 * every catalyst-like driver (no redundant category system, per the phase's
 * own instruction) — only collapsed where Cause Attribution genuinely
 * doesn't need the finer distinction.
 */

/** Every real `FinancialEventType` this module recognizes as its own named driver type; every other event type (a genuine, identifiable event that just isn't one of these six) becomes `COMPANY_EVENT_OTHER` — still real, still catalyst-like, just not specifically categorized. */
export const EVENT_TYPE_TO_DRIVER: Partial<Record<FinancialEventType, CauseDriverType>> = {
  EARNINGS: "EARNINGS",
  GUIDANCE: "GUIDANCE",
  REGULATION: "REGULATORY",
  LAWSUIT: "LEGAL",
  M_AND_A: "M_AND_A",
  MACRO: "MACRO",
  GEOPOLITICAL: "MACRO",
};

export function driverTypeForEvent(eventType: FinancialEventType): CauseDriverType {
  return EVENT_TYPE_TO_DRIVER[eventType] ?? "COMPANY_EVENT_OTHER";
}

/**
 * Phase 3G — CATALYST-LIKE vs SUPPORTING. A catalyst-like driver can
 * potentially explain WHY a move began; a supporting driver can only explain
 * HOW an already-established move is being reinforced (momentum/relative
 * strength/sector proxy/volume/volatility/broad market context) — it never
 * independently earns `CONFIRMED_CATALYST`/`LIKELY_DRIVER` on its own (see
 * `classification.ts`'s gates). `UNKNOWN` is neither — it's the honest
 * "couldn't categorize this evidence" state and is excluded from cause
 * reasoning entirely (see `builder.ts`'s driver resolution).
 */
export const CATALYST_LIKE_DRIVER_TYPES: ReadonlySet<CauseDriverType> = new Set([
  "EARNINGS",
  "GUIDANCE",
  "REGULATORY",
  "LEGAL",
  "M_AND_A",
  "MACRO",
  "COMPANY_EVENT_OTHER",
]);

export function isCatalystLikeDriverType(driverType: CauseDriverType): boolean {
  return CATALYST_LIKE_DRIVER_TYPES.has(driverType);
}
