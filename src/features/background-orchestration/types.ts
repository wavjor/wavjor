/**
 * Background Orchestration V1 — the deterministic contracts for WHEN
 * engines run. The orchestrator never duplicates an engine's calculation:
 * it decides scheduling, change-gating, fanout, retries, and durable
 * job/run bookkeeping, then delegates actual evaluation to the existing
 * (frozen) engine entry points through injected stage executors.
 *
 * Structural guarantees, by construction:
 * - AI NEVER DECIDES: zero LLM/Research calls anywhere in this feature;
 *   every decision (change classification, priority, retry, ordering) is a
 *   deterministic rule with explicit constants.
 * - SHARED TRUTH IS COMPUTED ONCE: market-level change detection is a
 *   `shared`-scope concern with no userId; user jobs receive a REFERENCE
 *   to the shared change (`sharedChangeKey`), never a per-user refetch of
 *   the same market truth. Personalization stays user-specific and never
 *   alters the shared snapshot.
 * - FAIL CLOSED: unavailable/simulated/stale data classifies as
 *   DATA_UNAVAILABLE (never NO_CHANGE), provider failure produces an
 *   honest FAILED/retry state (never an "all clear", never a fabricated
 *   engine result), and a missing previous snapshot is a BASELINE, not a
 *   fake meaningful change.
 * - SERVERLESS-SAFE: domain correctness never depends on process memory —
 *   jobs, runs, and snapshots are repository state; concurrent workers are
 *   arbitrated by idempotent job identity + atomic claim/lease semantics.
 * - Deterministic: same inputs + same repository state + same explicit
 *   `now` produce identical decisions, ids, and orderings. No hidden
 *   `Date.now()` in domain modules.
 */

// ---------------------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------------------

/**
 * `SHARED_CHEAP_WATCH` owns market-truth change detection for a symbol set
 * (no user attached); `USER_EVALUATION` owns the per-user heavy pipeline
 * (Intelligence/Fusion → Signal → Radar). `GLOBAL_MARKET_SCAN` (Final
 * Production Wiring Phase) owns the Global Market Scanner
 * (features/market-scanner/service.ts) — always shared-scope, no userId,
 * no fixed symbol list (it discovers its own universe), and structurally
 * separate from `SHARED_CHEAP_WATCH`'s fixed-symbol change detection.
 * `OUTCOME_EVALUATION` (Final Production Wiring Phase) owns the daily
 * Outcome Evaluation sweep (features/outcome-evaluation/service.ts) —
 * likewise always shared-scope/no userId (it reads across every user's
 * Radar situations in one bounded pass), on its own 24-hour cadence,
 * structurally separate from every other job type's cadence. The union is
 * deliberately closed — a new background concern is a new explicit type,
 * never a stringly-typed variant.
 */
export type OrchestrationJobType =
  "SHARED_CHEAP_WATCH" | "USER_EVALUATION" | "GLOBAL_MARKET_SCAN" | "OUTCOME_EVALUATION";

/**
 * WHY a `USER_EVALUATION` job exists — the minimum domain distinction the
 * user pipeline needs (Background User Pipeline Wiring phase):
 * - `CHANGE_DRIVEN`: spawned by shared-change fanout; heavy work was
 *   already justified by the shared cheap watch (`sharedChangeKey`).
 * - `BOOTSTRAP`: the user's own context changed (onboarding finished,
 *   holding added, watchlist changed, ...) — heavy work is justified by
 *   the user-context change itself, so the meaningful-market-change gate
 *   is BYPASSED. Bootstrap never fabricates a market change: cheap watch
 *   still runs honestly (establishing a baseline snapshot), it just no
 *   longer gates the heavy stages.
 * - `PERIODIC` (Always-On Fix V1): the durable evaluation heartbeat —
 *   scheduled on a fixed cadence regardless of whether anything changed,
 *   so production can truthfully prove "Wavjor checked" even when nothing
 *   is newsworthy. Deliberately behaves EXACTLY like `CHANGE_DRIVEN` for
 *   gating purposes (real cheap watch runs, heavy stages only proceed if
 *   `isHeavyWorkWarranted` — see `stage-plan.ts`): a periodic tick is a
 *   REAL check, never a fabricated "all clear." Its only purpose is
 *   observability (`reasonCodes`/`triggerReason` on the run record) — it
 *   changes WHY a job was scheduled, never HOW it's evaluated.
 * Absent (`undefined`, pre-existing rows/jobs) behaves exactly like
 * `CHANGE_DRIVEN` — the historical gating semantics.
 */
export type UserEvaluationTriggerReason = "CHANGE_DRIVEN" | "BOOTSTRAP" | "PERIODIC";

export type OrchestrationScopeKind = "shared" | "user";

export type OrchestrationJobStatus =
  "PENDING" | "RUNNING" | "SUCCEEDED" | "FAILED" | "SKIPPED" | "DEFERRED";

/**
 * One unit of schedulable work. `jobId` IS the idempotency key (see
 * `idempotency.ts`): the same logical work in the same evaluation bucket
 * always produces the same id, so duplicate cron ticks / racing workers /
 * retried enqueues collapse onto one row. Never a random id.
 */
export type OrchestrationJob = {
  jobId: string;
  /** Identical to `jobId` — kept as its own field so the contract states the identity guarantee explicitly. */
  idempotencyKey: string;
  jobType: OrchestrationJobType;
  scopeKind: OrchestrationScopeKind;
  /** Required for `user` scope, `null` for `shared` — market truth carries no userId. */
  userId: string | null;
  /** Uppercase, sorted, deduped. */
  symbols: string[];
  /** 0-100 — scheduling order only; never touches market truth. */
  priority: number;
  reasonCodes: string[];
  /** Deterministic reference to the shared change that spawned this job (fanout) — the shared truth identity every affected user's job shares. `null` for directly scheduled jobs. */
  sharedChangeKey: string | null;
  /** `USER_EVALUATION` only — see `UserEvaluationTriggerReason`. Optional/absent for shared jobs and pre-existing rows (treated as the historical change-gated semantics). */
  triggerReason?: UserEvaluationTriggerReason;
  dueAt: string;
  status: OrchestrationJobStatus;
  attemptCount: number;
  leaseOwner: string | null;
  leaseExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
};

// ---------------------------------------------------------------------------
// Runs + stages
// ---------------------------------------------------------------------------

export type OrchestrationStage =
  | "ACQUIRE_CONTEXT"
  | "CHEAP_WATCH"
  | "USER_FANOUT"
  | "INTELLIGENCE_FUSION"
  | "SIGNAL_EVALUATION"
  | "RADAR_EVALUATION"
  | "PERSIST_RESULTS"
  /** `GLOBAL_MARKET_SCAN`'s single stage — bypasses ACQUIRE_CONTEXT/CHEAP_WATCH entirely (see runner.ts). */
  | "GLOBAL_MARKET_SCAN"
  /** `OUTCOME_EVALUATION`'s single stage — same dispatch-bypass pattern as `GLOBAL_MARKET_SCAN` (see runner.ts). */
  | "OUTCOME_EVALUATION";

export type OrchestrationStageStatus = "RAN" | "SKIPPED" | "FAILED";

/**
 * Auditable per-stage outcome. `counts` carries only already-knowable
 * metadata (entities evaluated, users affected, jobs enqueued, ...) —
 * never invented monetary costs. `durationMs` is `null` unless a runtime
 * adapter supplies real timing; the domain never fabricates one.
 */
export type OrchestrationStageResult = {
  stage: OrchestrationStage;
  status: OrchestrationStageStatus;
  reasonCode: string;
  counts: Record<string, number>;
  /** True only when this stage actually invoked a code path that can reach an external provider. */
  providerStageCalled: boolean;
  /** True when the stage reused an already-computed upstream result instead of recomputing. */
  reusedUpstreamResult: boolean;
  durationMs: number | null;
};

export type OrchestrationFailureClassification = "RETRYABLE" | "NON_RETRYABLE" | "UNKNOWN";

export type OrchestrationFailure = {
  classification: OrchestrationFailureClassification;
  reasonCode: string;
};

export type OrchestrationRunStatus = "SUCCEEDED" | "FAILED" | "SKIPPED";

/**
 * One execution attempt's immutable record — append-only via the
 * repository, never rewritten. `runId` is deterministic
 * (`<jobId>:r:<attempt>`).
 */
export type OrchestrationRun = {
  runId: string;
  jobId: string;
  attempt: number;
  startedAt: string;
  completedAt: string;
  status: OrchestrationRunStatus;
  /** Always in the canonical stage order (see `stage-plan.ts`) — deterministic, auditable. */
  stageResults: OrchestrationStageResult[];
  failure: OrchestrationFailure | null;
  /** Set when a bounded retry was scheduled — `null` otherwise. */
  retryScheduledAt: string | null;
  reasonCodes: string[];
};

// ---------------------------------------------------------------------------
// Cheap Watch
// ---------------------------------------------------------------------------

/**
 * Deterministic change classification. `DATA_UNAVAILABLE` is the honest
 * fail-closed state (simulated/missing/stale/unparseable input — never
 * silently NO_CHANGE); `BASELINE` is the bootstrap state when no previous
 * snapshot exists (never a fake MEANINGFUL_CHANGE).
 */
export type ChangeClass =
  | "NO_CHANGE"
  | "MINOR_CHANGE"
  | "MEANINGFUL_CHANGE"
  | "URGENT_CHANGE"
  | "BASELINE"
  | "DATA_UNAVAILABLE";

/** One symbol's cheap observation — mapped from the existing `MarketQuote` contract by the acquisition adapter; the domain never sees a raw provider payload. */
export type CheapWatchEntry = {
  symbol: string;
  price: number;
  changePercent: number;
  observedAt: string;
  isSimulated: boolean;
};

export type CheapWatchSnapshot = {
  /** Deterministic scope identity (`watch:<scope>:<symbols-hash>`) — the durable dedup key for snapshots. */
  scopeKey: string;
  entries: CheapWatchEntry[];
  capturedAt: string;
};

export type SymbolChange = {
  symbol: string;
  changeClass: ChangeClass;
  /** Price delta vs the previous snapshot in percent — `null` when it cannot be honestly computed. */
  deltaPercent: number | null;
  reasons: string[];
};

export type CheapWatchOutcome = {
  scopeKey: string;
  overallClass: ChangeClass;
  symbolChanges: SymbolChange[];
  /** The new snapshot to persist — becomes the next evaluation's baseline. */
  snapshot: CheapWatchSnapshot;
  isBaseline: boolean;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// Priority inputs
// ---------------------------------------------------------------------------

/**
 * Compact, deterministic summary of active Signal/Radar state — priority
 * boosts only. Priority changes WHEN work runs, never what any engine
 * concludes.
 */
export type ActiveStateSummary = {
  criticalRadarCount: number;
  changingRadarCount: number;
  signalsDueForReview: number;
  signalsNearingStale: number;
};

// ---------------------------------------------------------------------------
// Fanout
// ---------------------------------------------------------------------------

export type UserAssetAffinity = {
  userId: string;
  symbol: string;
  kind: "owned" | "watchlist";
};

export type AffectedUser = {
  userId: string;
  /** The changed symbols this user has affinity to — sorted. */
  symbols: string[];
  kinds: ("owned" | "watchlist")[];
};

/** The shared market change identity every fanned-out user job references — computed once, never per user. */
export type SharedChange = {
  sharedChangeKey: string;
  symbols: string[];
  overallClass: ChangeClass;
  evaluatedAt: string;
};
