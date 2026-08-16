import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveCategory } from "@/lib/market-data";
import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import { EVIDENCE_STALE_AFTER_HOURS } from "@/features/radar-engine/freshness";
import { getLiveMarketRegimeContext } from "@/features/market-regime/live";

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
};

const OWNED_RELEVANCE_CLASSES = new Set(["DIRECTLY_AFFECTS_YOU", "RELEVANT_TO_YOU"]);
const NOT_OWNED_RELEVANCE_CLASSES = new Set(["BROADER_OPPORTUNITY", "MARKET_WIDE"]);
const ACTIVE_LIFECYCLES = new Set(["NEW", "ACTIVE", "STRENGTHENING", "WEAKENING"]);

export async function getRadarCoverageDiagnostics(): Promise<RadarCoverageDiagnostics> {
  try {
    const supabase = createAdminClient();
    const nowMs = Date.now();

    const [{ data: situationRows }, { data: jobRows }, { data: runRows }, candidateStats, regime] =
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
    };
  } catch (error) {
    console.error(
      "[admin/radar-diagnostics] reading Radar coverage diagnostics failed — degrading to empty/unknown",
      error,
    );
    return EMPTY_DIAGNOSTICS;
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
