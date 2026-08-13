/**
 * Standardized flag keys — the exact `feature_flags.key` values this phase
 * introduces. Centralized so every reader/writer (this codebase's
 * evaluator calls, and the admin panel row an operator creates later)
 * agrees on the exact string. NEITHER row is inserted by this phase —
 * missing-flag evaluates to `false` (see `evaluator.ts`), so both concerns
 * stay off until an operator explicitly creates+enables the row.
 */

/** Gates whether the GLOBAL_MARKET_SCAN job runs at all (Stage 0 off / Stage 1+ on) — evaluated with no `userId` (a global, not per-user, concern). */
export const GLOBAL_MARKET_SCANNER_FLAG_KEY = "global_market_scanner";

/** Gates whether a SPECIFIC user's USER_EVALUATION job receives Global Scanner discovery fan-out — evaluated per-user, separate from the scanner's own on/off. */
export const USER_DISCOVERY_ROLLOUT_FLAG_KEY = "market_intelligence_v2_discovery";
