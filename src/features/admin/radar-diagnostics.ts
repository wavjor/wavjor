import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveCategory } from "@/lib/market-data";
import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import { EVIDENCE_STALE_AFTER_HOURS } from "@/features/radar-engine/freshness";
import { getLiveMarketRegimeContext } from "@/features/market-regime/live";
import { CRYPTO_TIER2_SYMBOLS, CRYPTO_TIER2_WINDOW_SIZE } from "@/features/market-scanner/crypto-discovery";

/**
 * Wavjor Radar Expansion (sections 25/26) — the one place staff can see
 * whether Radar is genuinely broad and healthy across every asset class and
 * domain, not just "the scheduler ran" (`orchestration-diagnostics.ts`
 * already covers that). Read-only, service-role (same access pattern as
 * `research-data.ts`), bounded reads, degrades to an honest empty/zero
 * shape on any failure — never a fabricated coverage number.
 *
 * `radar_situations` RLS is owner-only SELECT with no client write policy
 * (service-role only) — an admin diagnostics read across every user
 * necessarily uses the admin client, same as `research-data.ts`. Only
 * AGGREGATE counts/distributions are ever returned — no individual user
 * id, symbol-to-user mapping, or other per-user identifying detail leaves
 * this module, matching `research-data.ts`'s own established discipline.
 *
 * Several wishlist items from the task brief are deliberately reported as
 * `null` ("not derivable from existing data") rather than a fabricated
 * number — see each field's own comment for why.
 */

const MAX_BOUNDED_ROWS = 500; // same bounded-read discipline as research-data.ts/orchestration-diagnostics.ts

type RadarSituationDiagnosticsRow = {
  user_id: string;
  primary_symbol: string | null;
  lifecycle: string;
  payload: {
    situationType?: string;
    provenance?: string;
    isSimulated?: boolean;
    lastObservedAt?: string;
    personalRelevance?: { relevanceClass?: string | null } | null;
  } | null;
};

export type RadarCoverageDiagnostics = {
  /** Distinct `primary_symbol` values across the sampled active-situation set (symbol-less sector/market/macro situations excluded from this count by definition). */
  assetsMonitored: number;
  /** `resolveCategory()` split over `assetsMonitored` — the SAME classifier the weekend-closure fix in `opportunities/service.ts` already uses, never a second one. */
  assetClassBreakdown: { crypto: number; equity: number; other: number };
  /**
   * Radar Fusion coverage — computed with the EXACT SAME rule
   * `opportunities/fusion.ts`'s `applyRadarFusion()` uses (a symbol group
   * fuses only when it contains 2+ DISTINCT `situationType`s), over active,
   * non-terminal situations. `symbolGroupsFusable` is how many distinct
   * (user, symbol) pairs WOULD collapse into one canonical card;
   * `situationsAbsorbable` is the total count of situations that fusion
   * would fold into a primary (i.e. never rendered as their own card).
   */
  situationsFused: { symbolGroupsFusable: number; situationsAbsorbable: number };
  /** `lastObservedAt` older than `EVIDENCE_STALE_AFTER_HOURS` (72h) — the SAME bar Radar's own situation-level freshness already uses. */
  staleSituations: number;
  ownedVsNonOwned: { owned: number; notOwned: number; unclassified: number };
  /** `relevanceClass = MARKET_WIDE` AND evidentiary provenance AND not simulated — the exact `isActiveQualifyingSituation` gate `opportunities/service.ts` already applies, never a looser count. */
  marketWideCount: number;
  /** `situationType = COMPANY_EVENT` — the closest existing proxy for "news/event coverage" (Radar has no separate news-ingestion counter). */
  newsEventCoverage: { total: number; live: number; mockOrUnavailable: number };
  /** `true` when `getLiveMarketRegimeContext()` is currently returning a real classification (cached or freshly fetched), `false` when it's degraded to `null`. A live HEALTH CHECK, not a per-situation count — regime is presentation-time-computed, never persisted per situation. */
  regimeHealthy: boolean;
  /** Most recent `orchestration_runs.completed_at` per `orchestration_jobs.job_type` — `null` for a type with zero run history. */
  lastRunByJobType: Record<string, string | null>;
  /**
   * `global_candidates.qualifies` split — real materiality-gate outcome
   * from the Global Scanner. `null` (both fields) only if the read itself
   * fails; the table is intentionally shared/global (no per-user split).
   */
  candidateMateriality: { generated: number; qualifying: number; droppedByMateriality: number } | null;
  /** Not derivable from existing persisted state — Radar Fusion is presentation-layer only (no persisted "this was a duplicate" flag), and no separate raw-duplicate counter exists upstream of it. Honestly `null`, never fabricated. */
  duplicatesSuppressed: null;
  /** Not derivable — `orchestration-diagnostics.ts`'s failure tracking is per-run, not per-intelligence-domain (sector/macro/regime don't have their own success/failure counters). Honestly `null`. */
  perDomainDegradation: null;
  /**
   * Radar Crypto Coverage Expansion — makes the Tier 1 (always-on) / Tier 2
   * (rotating) split objectively visible from real `global_candidates` rows
   * rather than trusting "the scheduler ran." `alwaysOnCount`/
   * `rotatingScannedThisCycle` are LIVE counts, never the design constants —
   * `rotatingPoolSize`/`rotatingWindowSize` below ARE the design constants,
   * shown alongside so staff can see live vs. intended side by side.
   * `attemptedLastCycle`/`firstPassSuccessLastCycle`/`retryRecoveredLastCycle`/
   * `finalFailureLastCycle`/`failuresByCategoryLastCycle` are Crypto Coverage
   * Instrumentation's real numbers (`background-orchestration/service.ts`'s
   * `runGlobalMarketScan`, flattened into the most recent `GLOBAL_MARKET_SCAN`
   * run's `orchestration_runs.payload.stageResults[0].counts` — no schema
   * addition needed, the jsonb column already existed). `null` only if no
   * GLOBAL_MARKET_SCAN run has ever recorded them (pre-instrumentation
   * history) — never a fabricated number.
   */
  cryptoTier2Coverage: {
    alwaysOnCount: number;
    rotatingScannedThisCycle: number;
    rotatingEverScanned: number;
    rotatingPoolSize: number;
    rotatingWindowSize: number;
    neverScanned: number;
    lastScanAt: string | null;
    attemptedLastCycle: number | null;
    firstPassSuccessLastCycle: number | null;
    retryRecoveredLastCycle: number | null;
    finalFailureLastCycle: number | null;
    failuresByCategoryLastCycle: Record<string, number> | null;
  } | null;
};

const EMPTY_DIAGNOSTICS: RadarCoverageDiagnostics = {
  assetsMonitored: 0,
  assetClassBreakdown: { crypto: 0, equity: 0, other: 0 },
  situationsFused: { symbolGroupsFusable: 0, situationsAbsorbable: 0 },
  staleSituations: 0,
  ownedVsNonOwned: { owned: 0, notOwned: 0, unclassified: 0 },
  marketWideCount: 0,
  newsEventCoverage: { total: 0, live: 0, mockOrUnavailable: 0 },
  regimeHealthy: false,
  lastRunByJobType: {},
  candidateMateriality: null,
  duplicatesSuppressed: null,
  perDomainDegradation: null,
  cryptoTier2Coverage: null,
};

const OWNED_RELEVANCE_CLASSES = new Set(["DIRECTLY_AFFECTS_YOU", "RELEVANT_TO_YOU"]);
const NOT_OWNED_RELEVANCE_CLASSES = new Set(["BROADER_OPPORTUNITY", "MARKET_WIDE"]);
const ACTIVE_LIFECYCLES = new Set(["NEW", "ACTIVE", "STRENGTHENING", "WEAKENING"]);

export async function getRadarCoverageDiagnostics(): Promise<RadarCoverageDiagnostics> {
  try {
    const supabase = createAdminClient();
    const nowMs = Date.now();

    const [{ data: situationRows }, { data: jobRows }, { data: runRows }, candidateStats, regime, cryptoTier2Coverage] =
      await Promise.all([
        supabase
          .from("radar_situations")
          .select("user_id, primary_symbol, lifecycle, payload")
          .limit(MAX_BOUNDED_ROWS),
        supabase.from("orchestration_jobs").select("job_id, job_type").limit(MAX_BOUNDED_ROWS),
        supabase
          .from("orchestration_runs")
          .select("job_id, status, completed_at")
          .order("completed_at", { ascending: false })
          .limit(MAX_BOUNDED_ROWS),
        readCandidateMateriality(supabase),
        getLiveMarketRegimeContext().catch(() => null),
        readCryptoTier2Coverage(supabase),
      ]);

    const rows = (situationRows ?? []) as RadarSituationDiagnosticsRow[];
    const activeRows = rows.filter((row) => ACTIVE_LIFECYCLES.has(row.lifecycle));

    const symbols = new Set<string>();
    const assetClassBreakdown = { crypto: 0, equity: 0, other: 0 };
    for (const symbol of new Set(activeRows.map((row) => row.primary_symbol).filter((s): s is string => s !== null))) {
      symbols.add(symbol);
      const category = resolveCategory(symbol);
      if (category === "crypto") assetClassBreakdown.crypto += 1;
      else if (category === "us-stock" || category === "bist") assetClassBreakdown.equity += 1;
      else assetClassBreakdown.other += 1;
    }

    let staleSituations = 0;
    const ownedVsNonOwned = { owned: 0, notOwned: 0, unclassified: 0 };
    let marketWideCount = 0;
    const newsEventCoverage = { total: 0, live: 0, mockOrUnavailable: 0 };

    for (const row of activeRows) {
      const payload = row.payload;
      if (!payload) continue;

      const lastObservedAt = payload.lastObservedAt;
      if (lastObservedAt) {
        const ageHours = (nowMs - Date.parse(lastObservedAt)) / (60 * 60 * 1000);
        if (Number.isFinite(ageHours) && ageHours > EVIDENCE_STALE_AFTER_HOURS) staleSituations += 1;
      }

      const relevanceClass = payload.personalRelevance?.relevanceClass ?? null;
      if (relevanceClass && OWNED_RELEVANCE_CLASSES.has(relevanceClass)) ownedVsNonOwned.owned += 1;
      else if (relevanceClass && NOT_OWNED_RELEVANCE_CLASSES.has(relevanceClass)) ownedVsNonOwned.notOwned += 1;
      else ownedVsNonOwned.unclassified += 1;

      const provenance = payload.provenance;
      const isEvidentiary = provenance ? isEvidentiaryProvenance(provenance as never) : false;
      if (relevanceClass === "MARKET_WIDE" && isEvidentiary && payload.isSimulated !== true) {
        marketWideCount += 1;
      }

      if (payload.situationType === "COMPANY_EVENT") {
        newsEventCoverage.total += 1;
        if (isEvidentiary) newsEventCoverage.live += 1;
        else newsEventCoverage.mockOrUnavailable += 1;
      }
    }

    // Radar Fusion coverage — mirrors `opportunities/fusion.ts`'s own
    // fusability rule exactly: group by (user, symbol), fusable only when
    // 2+ DISTINCT situationTypes exist in the group.
    const bySymbolKey = new Map<string, Set<string>>();
    const countBySymbolKey = new Map<string, number>();
    for (const row of activeRows) {
      if (!row.primary_symbol || !row.payload?.situationType) continue;
      const key = `${row.user_id}:${row.primary_symbol}`;
      const types = bySymbolKey.get(key) ?? new Set<string>();
      types.add(row.payload.situationType);
      bySymbolKey.set(key, types);
      countBySymbolKey.set(key, (countBySymbolKey.get(key) ?? 0) + 1);
    }
    let symbolGroupsFusable = 0;
    let situationsAbsorbable = 0;
    for (const [key, types] of bySymbolKey) {
      if (types.size < 2) continue;
      symbolGroupsFusable += 1;
      situationsAbsorbable += (countBySymbolKey.get(key) ?? 1) - 1;
    }

    const jobTypeById = new Map((jobRows ?? []).map((job) => [job.job_id, job.job_type as string]));
    const lastRunByJobType: Record<string, string | null> = {};
    for (const run of runRows ?? []) {
      const jobType = jobTypeById.get(run.job_id);
      if (!jobType) continue;
      if (!lastRunByJobType[jobType]) lastRunByJobType[jobType] = run.completed_at;
    }

    return {
      assetsMonitored: symbols.size,
      assetClassBreakdown,
      situationsFused: { symbolGroupsFusable, situationsAbsorbable },
      staleSituations,
      ownedVsNonOwned,
      marketWideCount,
      newsEventCoverage,
      regimeHealthy: regime !== null,
      lastRunByJobType,
      candidateMateriality: candidateStats,
      duplicatesSuppressed: null,
      perDomainDegradation: null,
      cryptoTier2Coverage,
    };
  } catch (error) {
    console.error(
      "[admin/radar-diagnostics] reading Radar coverage diagnostics failed — degrading to empty/unknown",
      error,
    );
    return EMPTY_DIAGNOSTICS;
  }
}

/** "This cycle" = the most recent `updated_at` batch among rotating (SUPPORTED-coverage) crypto rows — a scan cycle upserts every symbol in its window with the same run's timestamp, so the max timestamp identifies the latest cycle without needing a separate run-id column. */
const RECENT_CYCLE_WINDOW_MS = 5 * 60 * 1000;

async function readCryptoTier2Coverage(
  supabase: ReturnType<typeof createAdminClient>,
): Promise<RadarCoverageDiagnostics["cryptoTier2Coverage"]> {
  try {
    const [{ data, error }, { data: scanRuns }] = await Promise.all([
      supabase.from("global_candidates").select("symbol, coverage, updated_at").eq("asset_class", "crypto"),
      supabase
        .from("orchestration_runs")
        .select("payload")
        .like("job_id", "job:GLOBAL_MARKET_SCAN:%")
        .order("started_at", { ascending: false })
        .limit(1),
    ]);
    if (error || !data) return null;

    const lastScanCounts = (scanRuns?.[0]?.payload as { stageResults?: { counts?: Record<string, number> }[] } | null)
      ?.stageResults?.[0]?.counts;
    const failuresByCategoryLastCycle = lastScanCounts
      ? Object.fromEntries(
          Object.entries(lastScanCounts)
            .filter(([key]) => key.startsWith("cryptoTier2Failure_"))
            .map(([key, value]) => [key.replace("cryptoTier2Failure_", ""), value]),
        )
      : null;

    const alwaysOnCount = data.filter((row) => row.coverage === "LIMITED").length;
    const rotatingRows = data.filter((row) => row.coverage === "SUPPORTED");
    const rotatingEverScanned = new Set(rotatingRows.map((row) => row.symbol)).size;

    const timestamps = data.map((row) => Date.parse(row.updated_at)).filter((ms) => Number.isFinite(ms));
    const lastScanMs = timestamps.length > 0 ? Math.max(...timestamps) : null;
    const rotatingScannedThisCycle =
      lastScanMs === null
        ? 0
        : new Set(
            rotatingRows
              .filter((row) => lastScanMs - Date.parse(row.updated_at) <= RECENT_CYCLE_WINDOW_MS)
              .map((row) => row.symbol),
          ).size;

    const everScannedSymbols = new Set(rotatingRows.map((row) => row.symbol));
    const neverScanned = CRYPTO_TIER2_SYMBOLS.filter(({ symbol }) => !everScannedSymbols.has(symbol)).length;

    return {
      alwaysOnCount,
      rotatingScannedThisCycle,
      rotatingEverScanned,
      rotatingPoolSize: CRYPTO_TIER2_SYMBOLS.length,
      rotatingWindowSize: CRYPTO_TIER2_WINDOW_SIZE,
      neverScanned,
      lastScanAt: lastScanMs === null ? null : new Date(lastScanMs).toISOString(),
      attemptedLastCycle: lastScanCounts?.cryptoTier2Attempted ?? null,
      firstPassSuccessLastCycle: lastScanCounts?.cryptoTier2FirstPassSuccess ?? null,
      retryRecoveredLastCycle: lastScanCounts?.cryptoTier2RetryRecovered ?? null,
      finalFailureLastCycle: lastScanCounts?.cryptoTier2FinalFailure ?? null,
      failuresByCategoryLastCycle:
        failuresByCategoryLastCycle && Object.keys(failuresByCategoryLastCycle).length > 0
          ? failuresByCategoryLastCycle
          : null,
    };
  } catch (error) {
    console.error("[admin/radar-diagnostics] reading crypto Tier 2 coverage failed", error);
    return null;
  }
}

export type RecentScanCycle = {
  startedAt: string;
  durationMs: number | null;
  universeSize: number;
  enrichedCount: number;
  filteredCount: number;
  candidatesPersisted: number;
  cryptoTier2Attempted: number | null;
  cryptoTier2FirstPassSuccess: number | null;
  cryptoTier2RetryRecovered: number | null;
  cryptoTier2FinalFailure: number | null;
};

/**
 * Radar admin diagnostics finish (Ultimate Pass Part 4 §3) — the last 10
 * real `GLOBAL_MARKET_SCAN` cycles, each cycle's REAL counts already
 * recorded on `orchestration_runs.payload` (Crypto Coverage Instrumentation
 * + the pre-existing universe/filter/enrich counts) — no new table, no
 * estimation. Deliberately does NOT try to also report "Radar situations
 * created this cycle" here: `radar_situations` rows are created by
 * `USER_EVALUATION`'s own RADAR_EVALUATION stage, a DIFFERENT job type on
 * its own per-user cadence — joining that onto a `GLOBAL_MARKET_SCAN`
 * cycle by nearest timestamp would fabricate a causal link that doesn't
 * really exist between the two independent jobs. `getRecentUserEvaluationActivity`
 * below reports that side honestly instead.
 */
export async function getRecentGlobalScanCycles(limit = 10): Promise<RecentScanCycle[]> {
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("orchestration_runs")
      .select("started_at, completed_at, payload")
      .like("job_id", "job:GLOBAL_MARKET_SCAN:%")
      .order("started_at", { ascending: false })
      .limit(limit);
    if (error || !data) return [];

    return data.map((run) => {
      const counts =
        (run.payload as { stageResults?: { counts?: Record<string, number> }[] } | null)?.stageResults?.[0]
          ?.counts ?? {};
      const startedMs = Date.parse(run.started_at);
      const completedMs = run.completed_at ? Date.parse(run.completed_at) : NaN;
      return {
        startedAt: run.started_at,
        durationMs: Number.isFinite(startedMs) && Number.isFinite(completedMs) ? completedMs - startedMs : null,
        universeSize: counts.universeSize ?? 0,
        enrichedCount: counts.enrichedCount ?? 0,
        filteredCount: counts.filteredCount ?? 0,
        candidatesPersisted: counts.candidatesPersisted ?? 0,
        cryptoTier2Attempted: counts.cryptoTier2Attempted ?? null,
        cryptoTier2FirstPassSuccess: counts.cryptoTier2FirstPassSuccess ?? null,
        cryptoTier2RetryRecovered: counts.cryptoTier2RetryRecovered ?? null,
        cryptoTier2FinalFailure: counts.cryptoTier2FinalFailure ?? null,
      };
    });
  } catch (error) {
    console.error("[admin/radar-diagnostics] reading recent scan cycles failed", error);
    return [];
  }
}

export type AssetClassLastSuccess = { assetClass: string; lastQualifyingAt: string | null; lastSeenAt: string | null };

/**
 * "Last success by asset class" — `lastQualifyingAt` is the real signal an
 * operator needs (when did this asset class last produce a materiality-
 * passing candidate, i.e. actual useful output, not just an attempt);
 * `lastSeenAt` (any row touched, qualifying or not) is included alongside
 * so a class that's being scanned but never qualifying (a real "quiet
 * class," not a broken one) is visibly different from a class that isn't
 * being scanned at all.
 */
export async function getLastSuccessByAssetClass(): Promise<AssetClassLastSuccess[]> {
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("global_candidates")
      .select("asset_class, qualifies, updated_at");
    if (error || !data) return [];

    const byClass = new Map<string, { lastQualifyingAt: string | null; lastSeenAt: string | null }>();
    for (const row of data) {
      const entry = byClass.get(row.asset_class) ?? { lastQualifyingAt: null, lastSeenAt: null };
      if (!entry.lastSeenAt || row.updated_at > entry.lastSeenAt) entry.lastSeenAt = row.updated_at;
      if (row.qualifies && (!entry.lastQualifyingAt || row.updated_at > entry.lastQualifyingAt)) {
        entry.lastQualifyingAt = row.updated_at;
      }
      byClass.set(row.asset_class, entry);
    }
    return Array.from(byClass.entries())
      .map(([assetClass, v]) => ({ assetClass, ...v }))
      .sort((a, b) => a.assetClass.localeCompare(b.assetClass));
  } catch (error) {
    console.error("[admin/radar-diagnostics] reading last-success-by-asset-class failed", error);
    return [];
  }
}

async function readCandidateMateriality(
  supabase: ReturnType<typeof createAdminClient>,
): Promise<RadarCoverageDiagnostics["candidateMateriality"]> {
  try {
    const [{ count: generated }, { count: qualifying }] = await Promise.all([
      supabase.from("global_candidates").select("candidate_id", { count: "exact", head: true }),
      supabase.from("global_candidates").select("candidate_id", { count: "exact", head: true }).eq("qualifies", true),
    ]);
    if (generated === null || qualifying === null) return null;
    return { generated, qualifying, droppedByMateriality: generated - qualifying };
  } catch (error) {
    console.error("[admin/radar-diagnostics] reading global_candidates materiality split failed", error);
    return null;
  }
}
