import type {
  CheapWatchEntry,
  OrchestrationJob,
  UserAssetAffinity,
} from "@/features/background-orchestration/types";
import { buildSharedCheapWatchJob } from "@/features/background-orchestration/scheduler-policy";

/**
 * Test-only fixture builders — never imported by production code. Fixed
 * clock, one live fresh AAPL entry by default.
 */

export const ORCH_FIXTURE_NOW = "2026-08-10T12:00:00.000Z";
/** One 15-minute cheap-watch bucket later — a NEW idempotency bucket. */
export const ORCH_FIXTURE_NEXT_BUCKET = "2026-08-10T12:20:00.000Z";

export function buildEntry(overrides: Partial<CheapWatchEntry> = {}): CheapWatchEntry {
  return {
    symbol: "AAPL",
    price: 200,
    changePercent: 0.5,
    observedAt: ORCH_FIXTURE_NOW,
    isSimulated: false,
    ...overrides,
  };
}

export function buildSharedJob(overrides: Partial<OrchestrationJob> = {}): OrchestrationJob {
  const job = buildSharedCheapWatchJob({
    symbols: overrides.symbols ?? ["AAPL"],
    evaluatedAt: overrides.createdAt ?? ORCH_FIXTURE_NOW,
  });
  if (!job) throw new Error("fixture: failed to build shared job");
  return { ...job, ...overrides };
}

export function buildAffinities(): UserAssetAffinity[] {
  return [
    { userId: "user-owner", symbol: "AAPL", kind: "owned" },
    { userId: "user-watcher", symbol: "AAPL", kind: "watchlist" },
    { userId: "user-unrelated", symbol: "TSLA", kind: "owned" },
  ];
}
