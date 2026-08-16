import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/features/market-regime/live", () => ({ getLiveMarketRegimeContext: vi.fn() }));

import { createAdminClient } from "@/lib/supabase/admin";
import { getLiveMarketRegimeContext } from "@/features/market-regime/live";
import { getRadarCoverageDiagnostics } from "@/features/admin/radar-diagnostics";

type SituationRow = {
  user_id: string;
  primary_symbol: string | null;
  lifecycle: string;
  payload: Record<string, unknown> | null;
};
type JobRow = { job_id: string; job_type: string };
type RunRow = { job_id: string; status: string; completed_at: string };
type CandidateCounts = { generated: number; qualifying: number };

function mockClient(opts: {
  situations?: SituationRow[];
  jobs?: JobRow[];
  runs?: RunRow[];
  candidates?: CandidateCounts;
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
        return {
          select() {
            return this;
          },
          order() {
            return this;
          },
          limit() {
            return Promise.resolve({ data: opts.runs ?? [] });
          },
        };
      }
      if (table === "global_candidates") {
        if (opts.throwOnCandidates) throw new Error("boom");
        return {
          select(_cols: string, params?: { count?: string; head?: boolean }) {
            return {
              eq() {
                return Promise.resolve({ count: params?.count ? (opts.candidates?.qualifying ?? 0) : null });
              },
              then(resolve: (v: { count: number | null }) => unknown) {
                return resolve({ count: params?.count ? (opts.candidates?.generated ?? 0) : null });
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
});
