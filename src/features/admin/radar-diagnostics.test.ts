import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/features/market-regime/live", () => ({ getLiveMarketRegimeContext: vi.fn() }));

import { createAdminClient } from "@/lib/supabase/admin";
import { getLiveMarketRegimeContext } from "@/features/market-regime/live";
import {
  getRadarCoverageDiagnostics,
  getRecentGlobalScanCycles,
  getLastSuccessByAssetClass,
} from "@/features/admin/radar-diagnostics";

type SituationRow = {
  user_id: string;
  primary_symbol: string | null;
  lifecycle: string;
  payload: Record<string, unknown> | null;
};
type JobRow = { job_id: string; job_type: string };
type RunRow = { job_id: string; status: string; completed_at: string };
type CandidateCounts = { generated: number; qualifying: number };
type CryptoCandidateRow = { symbol: string; coverage: "LIMITED" | "SUPPORTED"; updated_at: string };

function mockClient(opts: {
  situations?: SituationRow[];
  jobs?: JobRow[];
  runs?: RunRow[];
  candidates?: CandidateCounts;
  cryptoCandidates?: CryptoCandidateRow[];
  /** The most recent GLOBAL_MARKET_SCAN run's payload — consumed only by the `.like(...)`-filtered query `readCryptoTier2Coverage` makes, kept separate from `runs` (the unfiltered `lastRunByJobType` query) so the two don't collide on the same mocked table. */
  latestScanPayload?: Record<string, unknown> | null;
  /** All `GLOBAL_MARKET_SCAN` runs, for `getRecentGlobalScanCycles` — same table/filter as `latestScanPayload` but with no `.limit(1)`, so it's a distinct opts field. */
  allScanRuns?: { started_at: string; completed_at: string | null; payload: Record<string, unknown> | null }[];
  /** Every `global_candidates` row (unfiltered by asset_class), for `getLastSuccessByAssetClass`'s plain `.select(cols)` with no `.eq()`. */
  allCandidates?: { asset_class: string; qualifies: boolean; updated_at: string }[];
  throwOnSituations?: boolean;
  throwOnCandidates?: boolean;
}) {
  return {
    from(table: string) {
      if (table === "radar_situations") {
        if (opts.throwOnSituations) throw new Error("boom");
        return {
          select() {
            return this;
          },
          limit() {
            return Promise.resolve({ data: opts.situations ?? [] });
          },
        };
      }
      if (table === "orchestration_jobs") {
        return {
          select() {
            return this;
          },
          limit() {
            return Promise.resolve({ data: opts.jobs ?? [] });
          },
        };
      }
      if (table === "orchestration_runs") {
        let filteredByLike = false;
        return {
          select() {
            return this;
          },
          like() {
            filteredByLike = true;
            return this;
          },
          order() {
            return this;
          },
          limit(n: number) {
            if (filteredByLike) {
              if (opts.allScanRuns !== undefined) {
                return Promise.resolve({ data: opts.allScanRuns.slice(0, n), error: null });
              }
              return Promise.resolve({
                data: opts.latestScanPayload === undefined ? [] : [{ payload: opts.latestScanPayload }],
                error: null,
              });
            }
            return Promise.resolve({ data: opts.runs ?? [] });
          },
        };
      }
      if (table === "global_candidates") {
        if (opts.throwOnCandidates) throw new Error("boom");
        return {
          select(_cols: string, params?: { count?: string; head?: boolean }) {
            // Count-query shape (readCandidateMateriality): `.select(cols, {count,head}).eq(...)`
            // resolves directly to `{ count }`. Row-query shape
            // (readCryptoTier2Coverage): `.select(cols).eq("asset_class", "crypto")`
            // resolves to `{ data, error }` — distinguished by whether `params.count` was passed.
            if (params?.count) {
              return {
                eq() {
                  return Promise.resolve({ count: opts.candidates?.qualifying ?? 0 });
                },
                then(resolve: (v: { count: number | null }) => unknown) {
                  return resolve({ count: opts.candidates?.generated ?? 0 });
                },
              };
            }
            return {
              eq() {
                return Promise.resolve({ data: opts.cryptoCandidates ?? [], error: null });
              },
              // `getLastSuccessByAssetClass` calls `.select(cols)` with no
              // further chaining at all — `await` looks for `.then` on
              // whatever `.select()` returned, so this object must itself
              // be thenable to resolve that shape.
              then(resolve: (v: { data: unknown; error: null }) => unknown) {
                return resolve({ data: opts.allCandidates ?? [], error: null });
              },
            };
          },
        };
      }
      throw new Error(`unexpected table: ${table}`);
    }, // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

function situation(overrides: Partial<SituationRow> = {}): SituationRow {
  return {
    user_id: "u1",
    primary_symbol: "AAPL",
    lifecycle: "ACTIVE",
    payload: {
      situationType: "ASSET_MOVE",
      provenance: "LIVE",
      isSimulated: false,
      lastObservedAt: new Date().toISOString(),
      personalRelevance: { relevanceClass: "DIRECTLY_AFFECTS_YOU" },
    },
    ...overrides,
  };
}

describe("getRadarCoverageDiagnostics", () => {
  it("splits assets monitored by asset class using resolveCategory -- crypto vs equity", async () => {
    vi.mocked(createAdminClient).mockReturnValue(
      mockClient({
        situations: [
          situation({ primary_symbol: "AAPL" }),
          situation({ primary_symbol: "BTC" }),
        ],
      }),
    );
    vi.mocked(getLiveMarketRegimeContext).mockResolvedValue(null);

    const result = await getRadarCoverageDiagnostics();

    expect(result.assetsMonitored).toBe(2);
    expect(result.assetClassBreakdown).toEqual({ crypto: 1, equity: 1, other: 0 });
  });

  it("counts a symbol group as fusable only when it has 2+ DISTINCT situationTypes -- same rule as fusion.ts", async () => {
    vi.mocked(createAdminClient).mockReturnValue(
      mockClient({
        situations: [
          situation({ user_id: "u1", primary_symbol: "TSLA", payload: { situationType: "ASSET_MOVE", provenance: "LIVE" } }),
          situation({ user_id: "u1", primary_symbol: "TSLA", payload: { situationType: "COMPANY_EVENT", provenance: "LIVE" } }),
          // Same symbol, same type -- must NOT count as fusable (mirrors fusion.ts's own carve-out).
          situation({ user_id: "u1", primary_symbol: "MSFT", payload: { situationType: "ASSET_MOVE", provenance: "LIVE" } }),
          situation({ user_id: "u1", primary_symbol: "MSFT", payload: { situationType: "ASSET_MOVE", provenance: "LIVE" } }),
        ],
      }),
    );
    vi.mocked(getLiveMarketRegimeContext).mockResolvedValue(null);

    const result = await getRadarCoverageDiagnostics();

    expect(result.situationsFused).toEqual({ symbolGroupsFusable: 1, situationsAbsorbable: 1 });
  });

  it("flags a situation stale once lastObservedAt exceeds EVIDENCE_STALE_AFTER_HOURS (72h)", async () => {
    const fresh = situation({ payload: { lastObservedAt: new Date().toISOString() } });
    const stale = situation({
      payload: { lastObservedAt: new Date(Date.now() - 100 * 60 * 60 * 1000).toISOString() },
    });
    vi.mocked(createAdminClient).mockReturnValue(mockClient({ situations: [fresh, stale] }));
    vi.mocked(getLiveMarketRegimeContext).mockResolvedValue(null);

    const result = await getRadarCoverageDiagnostics();

    expect(result.staleSituations).toBe(1);
  });

  it("counts MARKET_WIDE only when evidentiary and non-simulated -- the exact isActiveQualifyingSituation gate", async () => {
    vi.mocked(createAdminClient).mockReturnValue(
      mockClient({
        situations: [
          situation({
            payload: {
              situationType: "SECTOR_MOVE",
              provenance: "LIVE",
              isSimulated: false,
              personalRelevance: { relevanceClass: "MARKET_WIDE" },
            },
          }),
          // UNAVAILABLE provenance -- must NOT count (matches the real production finding this session).
          situation({
            payload: {
              situationType: "COMPANY_EVENT",
              provenance: "UNAVAILABLE",
              isSimulated: false,
              personalRelevance: { relevanceClass: "MARKET_WIDE" },
            },
          }),
        ],
      }),
    );
    vi.mocked(getLiveMarketRegimeContext).mockResolvedValue(null);

    const result = await getRadarCoverageDiagnostics();

    expect(result.marketWideCount).toBe(1);
  });

  it("reports regimeHealthy true only when the live regime context resolves non-null", async () => {
    vi.mocked(createAdminClient).mockReturnValue(mockClient({ situations: [] }));
    vi.mocked(getLiveMarketRegimeContext).mockResolvedValue({
      trend: "TREND_UP",
      volatility: "NORMAL_VOL",
      indexSymbol: "SPX",
      windowTradingDays: 60,
      totalReturnPercent: 8,
      dailyVolatilityPercent: 1,
    });

    const result = await getRadarCoverageDiagnostics();

    expect(result.regimeHealthy).toBe(true);
  });

  it("reports the last run timestamp per job type from real orchestration history", async () => {
    vi.mocked(createAdminClient).mockReturnValue(
      mockClient({
        situations: [],
        jobs: [
          { job_id: "j1", job_type: "SHARED_CHEAP_WATCH" },
          { job_id: "j2", job_type: "GLOBAL_MARKET_SCAN" },
        ],
        runs: [
          { job_id: "j2", status: "SUCCEEDED", completed_at: "2026-08-16T16:00:00.000Z" },
          { job_id: "j1", status: "SUCCEEDED", completed_at: "2026-08-16T15:55:00.000Z" },
        ],
      }),
    );
    vi.mocked(getLiveMarketRegimeContext).mockResolvedValue(null);

    const result = await getRadarCoverageDiagnostics();

    expect(result.lastRunByJobType).toEqual({
      GLOBAL_MARKET_SCAN: "2026-08-16T16:00:00.000Z",
      SHARED_CHEAP_WATCH: "2026-08-16T15:55:00.000Z",
    });
  });

  it("degrades to the honest empty shape on a query failure, never throwing", async () => {
    vi.mocked(createAdminClient).mockReturnValue(mockClient({ throwOnSituations: true }));
    vi.mocked(getLiveMarketRegimeContext).mockResolvedValue(null);

    const result = await getRadarCoverageDiagnostics();

    expect(result.assetsMonitored).toBe(0);
    expect(result.candidateMateriality).toBeNull();
    expect(result.duplicatesSuppressed).toBeNull();
    expect(result.perDomainDegradation).toBeNull();
    expect(result.cryptoTier2Coverage).toBeNull();
  });

  it("excludes terminal (RESOLVED/INVALIDATED) situations from every coverage count", async () => {
    vi.mocked(createAdminClient).mockReturnValue(
      mockClient({
        situations: [
          situation({ lifecycle: "RESOLVED" }),
          situation({ lifecycle: "INVALIDATED" }),
          situation({ lifecycle: "ACTIVE" }),
        ],
      }),
    );
    vi.mocked(getLiveMarketRegimeContext).mockResolvedValue(null);

    const result = await getRadarCoverageDiagnostics();

    expect(result.assetsMonitored).toBe(1);
  });

  describe("cryptoTier2Coverage", () => {
    it("splits always-on (LIMITED) from rotating (SUPPORTED) coverage using real global_candidates rows", async () => {
      const now = new Date().toISOString();
      vi.mocked(createAdminClient).mockReturnValue(
        mockClient({
          situations: [],
          cryptoCandidates: [
            { symbol: "BTC", coverage: "LIMITED", updated_at: now },
            { symbol: "ETH", coverage: "LIMITED", updated_at: now },
            { symbol: "ATOM", coverage: "SUPPORTED", updated_at: now },
            { symbol: "XLM", coverage: "SUPPORTED", updated_at: now },
          ],
        }),
      );
      vi.mocked(getLiveMarketRegimeContext).mockResolvedValue(null);

      const result = await getRadarCoverageDiagnostics();

      expect(result.cryptoTier2Coverage?.alwaysOnCount).toBe(2);
      expect(result.cryptoTier2Coverage?.rotatingScannedThisCycle).toBe(2);
      expect(result.cryptoTier2Coverage?.rotatingEverScanned).toBe(2);
      expect(result.cryptoTier2Coverage?.lastScanAt).toBe(now);
    });

    it("only counts SUPPORTED rows updated within the recent-cycle window as 'scanned this cycle' -- a stale row from an earlier cycle still counts toward 'ever scanned' but not 'this cycle'", async () => {
      const now = new Date();
      const thisCycle = now.toISOString();
      const staleCycle = new Date(now.getTime() - 60 * 60 * 1000).toISOString(); // 1h old -- a much earlier cycle
      vi.mocked(createAdminClient).mockReturnValue(
        mockClient({
          situations: [],
          cryptoCandidates: [
            { symbol: "ATOM", coverage: "SUPPORTED", updated_at: thisCycle },
            { symbol: "XLM", coverage: "SUPPORTED", updated_at: staleCycle },
          ],
        }),
      );
      vi.mocked(getLiveMarketRegimeContext).mockResolvedValue(null);

      const result = await getRadarCoverageDiagnostics();

      expect(result.cryptoTier2Coverage?.rotatingScannedThisCycle).toBe(1);
      expect(result.cryptoTier2Coverage?.rotatingEverScanned).toBe(2);
    });

    it("computes neverScanned against the real CRYPTO_TIER2_SYMBOLS pool size, never a hardcoded 40", async () => {
      vi.mocked(createAdminClient).mockReturnValue(
        mockClient({ situations: [], cryptoCandidates: [] }),
      );
      vi.mocked(getLiveMarketRegimeContext).mockResolvedValue(null);

      const result = await getRadarCoverageDiagnostics();

      expect(result.cryptoTier2Coverage?.neverScanned).toBe(result.cryptoTier2Coverage?.rotatingPoolSize);
      expect(result.cryptoTier2Coverage?.lastScanAt).toBeNull();
    });

    it("degrades to null (never a fabricated zero) when the global_candidates read fails", async () => {
      vi.mocked(createAdminClient).mockReturnValue(
        mockClient({ situations: [], throwOnCandidates: true }),
      );
      vi.mocked(getLiveMarketRegimeContext).mockResolvedValue(null);

      const result = await getRadarCoverageDiagnostics();

      expect(result.cryptoTier2Coverage).toBeNull();
    });

    it("Crypto Coverage Instrumentation — surfaces real attempted/first-pass/retry/failure counts from the most recent GLOBAL_MARKET_SCAN run's payload", async () => {
      vi.mocked(createAdminClient).mockReturnValue(
        mockClient({
          situations: [],
          cryptoCandidates: [],
          latestScanPayload: {
            stageResults: [
              {
                counts: {
                  cryptoTier2Attempted: 15,
                  cryptoTier2FirstPassSuccess: 9,
                  cryptoTier2RetryRecovered: 3,
                  cryptoTier2FinalFailure: 3,
                  cryptoTier2Failure_rate_limit: 2,
                  cryptoTier2Failure_timeout: 1,
                },
              },
            ],
          },
        }),
      );
      vi.mocked(getLiveMarketRegimeContext).mockResolvedValue(null);

      const result = await getRadarCoverageDiagnostics();

      expect(result.cryptoTier2Coverage?.attemptedLastCycle).toBe(15);
      expect(result.cryptoTier2Coverage?.firstPassSuccessLastCycle).toBe(9);
      expect(result.cryptoTier2Coverage?.retryRecoveredLastCycle).toBe(3);
      expect(result.cryptoTier2Coverage?.finalFailureLastCycle).toBe(3);
      expect(result.cryptoTier2Coverage?.failuresByCategoryLastCycle).toEqual({
        "rate_limit": 2,
        "timeout": 1,
      });
    });

    it("Crypto Coverage Instrumentation — null (never a fabricated zero) when no GLOBAL_MARKET_SCAN run has ever recorded the counts", async () => {
      vi.mocked(createAdminClient).mockReturnValue(
        mockClient({ situations: [], cryptoCandidates: [], latestScanPayload: null }),
      );
      vi.mocked(getLiveMarketRegimeContext).mockResolvedValue(null);

      const result = await getRadarCoverageDiagnostics();

      expect(result.cryptoTier2Coverage?.attemptedLastCycle).toBeNull();
      expect(result.cryptoTier2Coverage?.failuresByCategoryLastCycle).toBeNull();
    });
  });
});

describe("getRecentGlobalScanCycles", () => {
  it("maps the last N real GLOBAL_MARKET_SCAN runs to their own recorded counts, most recent first", async () => {
    vi.mocked(createAdminClient).mockReturnValue(
      mockClient({
        allScanRuns: [
          {
            started_at: "2026-08-17T09:00:00.000Z",
            completed_at: "2026-08-17T09:00:00.300Z",
            payload: {
              stageResults: [
                {
                  counts: {
                    universeSize: 60,
                    enrichedCount: 9,
                    filteredCount: 9,
                    candidatesPersisted: 42,
                    cryptoTier2Attempted: 15,
                    cryptoTier2FirstPassSuccess: 12,
                    cryptoTier2RetryRecovered: 2,
                    cryptoTier2FinalFailure: 1,
                  },
                },
              ],
            },
          },
          {
            started_at: "2026-08-17T08:40:00.000Z",
            completed_at: "2026-08-17T08:40:00.200Z",
            payload: { stageResults: [{ counts: { universeSize: 60, candidatesPersisted: 40 } }] },
          },
        ],
      }),
    );

    const cycles = await getRecentGlobalScanCycles(10);

    expect(cycles).toHaveLength(2);
    expect(cycles[0].startedAt).toBe("2026-08-17T09:00:00.000Z");
    expect(cycles[0].durationMs).toBe(300);
    expect(cycles[0].universeSize).toBe(60);
    expect(cycles[0].cryptoTier2Attempted).toBe(15);
    expect(cycles[0].cryptoTier2FirstPassSuccess).toBe(12);
    // Second run's payload never recorded crypto instrumentation (pre-existing history) -- honest null, not a fabricated 0.
    expect(cycles[1].cryptoTier2Attempted).toBeNull();
    expect(cycles[1].candidatesPersisted).toBe(40);
  });

  it("degrades to an empty list (never fabricated cycles) on a read failure", async () => {
    vi.mocked(createAdminClient).mockReturnValue({
      from() {
        throw new Error("boom");
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    const cycles = await getRecentGlobalScanCycles(10);
    expect(cycles).toEqual([]);
  });
});

describe("getLastSuccessByAssetClass", () => {
  it("splits last-qualifying from last-seen per asset class from real global_candidates rows", async () => {
    vi.mocked(createAdminClient).mockReturnValue(
      mockClient({
        allCandidates: [
          { asset_class: "crypto", qualifies: false, updated_at: "2026-08-17T09:00:00.000Z" },
          { asset_class: "crypto", qualifies: true, updated_at: "2026-08-16T09:00:00.000Z" },
          { asset_class: "us-stock", qualifies: true, updated_at: "2026-08-17T08:00:00.000Z" },
        ],
      }),
    );

    const result = await getLastSuccessByAssetClass();
    const byClass = Object.fromEntries(result.map((r) => [r.assetClass, r]));

    // crypto was SEEN more recently (09:00) than it last QUALIFIED (08-16) -- a real, honest gap, not collapsed into one timestamp.
    expect(byClass.crypto.lastSeenAt).toBe("2026-08-17T09:00:00.000Z");
    expect(byClass.crypto.lastQualifyingAt).toBe("2026-08-16T09:00:00.000Z");
    expect(byClass["us-stock"].lastQualifyingAt).toBe("2026-08-17T08:00:00.000Z");
  });

  it("a class with zero qualifying rows ever reports lastQualifyingAt: null, never a fabricated timestamp", async () => {
    vi.mocked(createAdminClient).mockReturnValue(
      mockClient({
        allCandidates: [{ asset_class: "etf", qualifies: false, updated_at: "2026-08-17T09:00:00.000Z" }],
      }),
    );

    const result = await getLastSuccessByAssetClass();
    expect(result[0].lastQualifyingAt).toBeNull();
    expect(result[0].lastSeenAt).toBe("2026-08-17T09:00:00.000Z");
  });

  it("degrades to an empty list on a read failure", async () => {
    vi.mocked(createAdminClient).mockReturnValue(mockClient({ throwOnCandidates: true }));
    const result = await getLastSuccessByAssetClass();
    expect(result).toEqual([]);
  });
});
