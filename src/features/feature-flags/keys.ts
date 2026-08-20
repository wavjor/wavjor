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

/**
 * Master Brain Phase 3 §3.7 — narrowly-scoped operational kill switch for
 * shadow `SetupState` generation. Evaluated with no `userId` (a purely
 * global, non-per-user concern, same rationale as
 * `GLOBAL_MARKET_SCANNER_FLAG_KEY`) — read ONCE per orchestration tick, not
 * once per user job. OFF (the default — missing row evaluates to `false`,
 * same convention as every other flag) stops shadow writes ONLY:
 * `getBackgroundUserPipeline()` simply omits `runShadowSetupStateGeneration`
 * from the executor's dependencies, which is byte-for-byte the same
 * "absent = pre-existing behavior" path Phase 2 already proved inert. This
 * flag has no effect on Signal/Radar/Decision Tracking/HumanAction/Smart
 * Alerts — it can only ever turn shadow persistence on or off.
 */
export const MASTER_BRAIN_SHADOW_SETUP_STATE_FLAG_KEY = "master_brain_shadow_setup_state";

/**
 * Master Brain Phase 4.1 — narrowly-scoped operational kill switch for
 * shadow `MarketState` generation, mirroring
 * `MASTER_BRAIN_SHADOW_SETUP_STATE_FLAG_KEY`'s exact discipline: evaluated
 * with no `userId` (`MarketState` is a global singleton, not per-user),
 * read ONCE per orchestration tick — specifically inside the
 * `GLOBAL_MARKET_SCAN` executor, the one job type that already runs once
 * globally rather than once per user (see `background-orchestration/
 * market-state-production.ts`). OFF (the default) stops MarketState shadow
 * writes AND the new bounded global sector-ETF fetch that feeds them —
 * both are entirely absent when this flag is off, never a degraded-but-
 * still-firing computation. Independent of, and never toggled together
 * with, `MASTER_BRAIN_SHADOW_SETUP_STATE_FLAG_KEY` — turning this off has
 * zero effect on SetupState shadow generation, and vice versa.
 */
export const MASTER_BRAIN_MARKET_STATE_SHADOW_FLAG_KEY = "master_brain_market_state_shadow";

/**
 * Master Brain Phase 5.1 — narrowly-scoped operational kill switch for
 * shadow `AssetState` generation, mirroring
 * `MASTER_BRAIN_MARKET_STATE_SHADOW_FLAG_KEY`'s exact discipline: evaluated
 * with no `userId` (AssetState is global-per-symbol, never per-user), read
 * ONCE per orchestration tick — inside the `GLOBAL_MARKET_SCAN` executor,
 * alongside the MarketState shadow hook, never from `USER_EVALUATION`. OFF
 * (the default) stops AssetState shadow writes AND the new bounded global
 * per-symbol history/fundamentals fetch that feeds them (`background-
 * orchestration/asset-state-production.ts`) — both are entirely absent
 * when this flag is off, never a degraded-but-still-firing computation.
 * Independent of, and never toggled together with,
 * `MASTER_BRAIN_SHADOW_SETUP_STATE_FLAG_KEY` or
 * `MASTER_BRAIN_MARKET_STATE_SHADOW_FLAG_KEY`.
 */
export const MASTER_BRAIN_ASSET_STATE_SHADOW_FLAG_KEY = "master_brain_asset_state_shadow";
