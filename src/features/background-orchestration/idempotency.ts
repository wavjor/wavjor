import type {
  CheapWatchOutcome,
  OrchestrationJobType,
  OrchestrationScopeKind,
} from "@/features/background-orchestration/types";

/**
 * Deterministic identity — the foundation of "the same scheduled work must
 * not execute twice". Job ids are pure functions of (type, scope, entity/
 * user, evaluation time bucket, optional change fingerprint): a double
 * cron tick, a worker retry, a network retry, and two racing workers all
 * derive the SAME id and collapse onto one repository row. No random
 * component exists anywhere in logical identity.
 */

/**
 * Evaluation-bucket size per job type: two shared scans inside one
 * 15-minute bucket are the same logical work; user evaluations dedupe
 * hourly (a fanout fingerprint distinguishes genuinely new changes inside a
 * bucket). `GLOBAL_MARKET_SCAN` gets its own independent 20-minute bucket —
 * deliberately coarser than `SHARED_CHEAP_WATCH`'s 15 minutes (no working
 * FMP batch-quote endpoint means a full scan costs ~115-170 provider calls;
 * see market-scanner/universe.ts and shared-watch-universe.ts) and
 * deliberately NOT derived from or coupled to `SHARED_CHEAP_WATCH`'s
 * cadence — the two scans have unrelated symbol sets and unrelated cost
 * profiles.
 */
export const JOB_BUCKET_MINUTES: Record<OrchestrationJobType, number> = {
  SHARED_CHEAP_WATCH: 15,
  USER_EVALUATION: 60,
  GLOBAL_MARKET_SCAN: 20,
  // 24 hours — a daily sweep, deliberately coarse: Outcome Evaluation reads
  // trading-day closes, so re-running it every 5/20-minute tick would be
  // pure waste (no new EOD data exists between runs).
  OUTCOME_EVALUATION: 1440,
};

/** djb2 — tiny, stable, deterministic string hash (identity/dedup only, not security). */
export function stableHash(input: string): string {
  let hash = 5381;
  for (let i = 0; i < input.length; i += 1) {
    hash = ((hash << 5) + hash + input.charCodeAt(i)) | 0;
  }
  return (hash >>> 0).toString(36);
}

export function normalizeSymbols(symbols: string[]): string[] {
  return Array.from(new Set(symbols.map((symbol) => symbol.toUpperCase()))).sort();
}

/** `null` when the timestamp doesn't parse — the caller must fail closed (refuse to mint a job) rather than bucket on garbage. */
export function timeBucket(evaluatedAt: string, bucketMinutes: number): number | null {
  const ms = Date.parse(evaluatedAt);
  if (Number.isNaN(ms)) return null;
  return Math.floor(ms / (bucketMinutes * 60 * 1000));
}

/** Deterministic snapshot scope identity — shared across evaluations of the same scope so the previous snapshot is always found. */
export function snapshotScopeKey(
  scopeKind: OrchestrationScopeKind,
  userId: string | null,
  symbols: string[],
): string {
  return `watch:${scopeKind}:${userId ?? "shared"}:${stableHash(normalizeSymbols(symbols).join(","))}`;
}

/**
 * Deterministic fingerprint of WHAT changed — symbol, class, and delta
 * rounded to one decimal (so sub-noise wobble can't mint a new identity).
 * Lets a genuinely new change inside the same time bucket produce new
 * user-evaluation work while identical re-detections dedupe.
 */
export function changeFingerprint(outcome: CheapWatchOutcome): string {
  const parts = outcome.symbolChanges
    .map(
      (change) =>
        `${change.symbol}:${change.changeClass}:${
          change.deltaPercent === null ? "na" : change.deltaPercent.toFixed(1)
        }`,
    )
    .sort()
    .join("|");
  return stableHash(parts);
}

/** The shared change identity every fanned-out user job references — one per (scope, fingerprint, bucket), never per user. */
export function buildSharedChangeKey(
  outcome: CheapWatchOutcome,
  evaluatedAt: string,
): string | null {
  const bucket = timeBucket(evaluatedAt, JOB_BUCKET_MINUTES.SHARED_CHEAP_WATCH);
  if (bucket === null) return null;
  return `chg:${outcome.scopeKey}:${changeFingerprint(outcome)}:b${bucket}`;
}

/**
 * Always-On Fix V1 — the periodic USER_EVALUATION heartbeat's own bucket
 * size, deliberately NOT `JOB_BUCKET_MINUTES.USER_EVALUATION` (60 minutes,
 * used only by the BOOTSTRAP dedup path above). 10 minutes matches the
 * chosen production cadence (see `service.ts`'s `schedulePeriodicUserEvaluation`
 * doc comment for the cost/scale reasoning) — kept as its own named
 * constant, not folded into `JOB_BUCKET_MINUTES`, because that map is keyed
 * by job TYPE and both the bootstrap and periodic paths share the
 * `USER_EVALUATION` type but need different dedup granularity.
 */
export const PERIODIC_USER_EVALUATION_BUCKET_MINUTES = 10;

/**
 * Deterministic identity for a periodic USER_EVALUATION tick — one per
 * (user, 10-minute bucket), collapsing duplicate cron ticks within the same
 * window exactly like every other job builder in this module. Distinct
 * literal shape (`:periodic:b<bucket>`) from both the bootstrap key
 * (`buildIdempotencyKey`'s symbols-hash + 60-min bucket) and the
 * change-driven fanout key (`:fp<fingerprint>` suffix) — no collision is
 * possible between the three USER_EVALUATION identity families. `null` only
 * when the clock cannot honestly mint an identity (fail closed).
 */
export function buildPeriodicUserEvaluationJobId(
  userId: string,
  evaluatedAt: string,
): string | null {
  const bucket = timeBucket(evaluatedAt, PERIODIC_USER_EVALUATION_BUCKET_MINUTES);
  if (bucket === null) return null;
  return `job:USER_EVALUATION:user:${userId}:periodic:b${bucket}`;
}

export function buildIdempotencyKey(params: {
  jobType: OrchestrationJobType;
  scopeKind: OrchestrationScopeKind;
  userId: string | null;
  symbols: string[];
  evaluatedAt: string;
  /** For change-driven jobs — a fanout job's identity includes WHICH shared change spawned it. */
  changeFingerprint?: string | null;
}): string | null {
  const bucket = timeBucket(params.evaluatedAt, JOB_BUCKET_MINUTES[params.jobType]);
  if (bucket === null) return null;
  const symbolsHash = stableHash(normalizeSymbols(params.symbols).join(","));
  const base = `job:${params.jobType}:${params.scopeKind}:${params.userId ?? "shared"}:${symbolsHash}:b${bucket}`;
  return params.changeFingerprint ? `${base}:fp${params.changeFingerprint}` : base;
}
