import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DailyBrief } from "@/components/dashboard/daily-brief";
import { buildDailyBrief } from "@/components/dashboard/daily-brief-helpers";
import { IntelligenceSurface } from "@/components/dashboard/intelligence-surface";
import { WavjorRadar } from "@/components/dashboard/wavjor-radar";
import { buildRadarCandidates } from "@/components/dashboard/wavjor-radar-helpers";
import { WhileYouWereAway } from "@/components/dashboard/while-you-were-away";
import { WavjorWatching } from "@/components/dashboard/wavjor-watching";
import { WavjorActivityIndicator } from "@/components/dashboard/wavjor-activity-indicator";
import { deriveWavjorActivityStatus } from "@/features/always-on-status/activity-status";
import {
  buildMarketStatusCopy,
  resolveMultiMarketSessionStatus,
} from "@/features/always-on-status/market-session";
import { OpportunitiesFeed } from "@/components/opportunities/opportunities-feed";
import { OpportunityFilters } from "@/components/opportunities/opportunity-filters";
import { OpportunityScopeTabs } from "@/components/opportunities/opportunity-scope-tabs";
import { parseOpportunitiesUrlState } from "@/features/opportunities/url-params";
import {
  dedupeCrossEngineBySymbol,
  radarToBackgroundItem,
} from "@/features/background-intelligence/presentation";
import { buildRadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";
import type {
  BackgroundIntelligenceForDashboard,
  BackgroundIntelligenceItem,
  BackgroundMonitoringStatus,
} from "@/features/background-intelligence/types";
import { NEVER_RUN_MONITORING_STATUS } from "@/features/background-intelligence/types";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";
import type { RadarSituationRecord } from "@/features/radar-engine/types";
import { queryDiscoveryFeed } from "@/features/discovery-feed/query";
import { classifyPresentationTier } from "@/features/opportunities/service";
import type { OpportunityItem } from "@/features/opportunities/types";
import {
  ACTION_FIRST_DASHBOARD_RECORDS,
  ACTION_FIRST_DRAWER_PRESENTATIONS,
  ACTION_FIRST_NO_ACTION_RECORDS,
  ACTION_FIRST_OPPORTUNITIES_RECORDS,
  ACTION_FIRST_PRESENTATIONS,
  ACTION_FIRST_WAIT_RECORDS,
  buildHumanActionPreviewDecisions,
  CROSS_SURFACE_ONDS_OPPORTUNITY_ITEM,
  CROSS_SURFACE_ONDS_PRESENTATION,
  CROSS_SURFACE_ONDS_RECORDS,
  CROSS_SURFACE_ONDS_TODAY,
  FIVE_SECOND_TEST_AAPL,
  FIVE_SECOND_TEST_SPCX,
  FIVE_SECOND_TEST_TSLA,
  DAILY_BRIEF_SCENARIOS,
  EVIDENCE_ENGINE_SCENARIOS,
  LEGACY_DUPLICATE_SIGNAL_ITEM,
  OPPORTUNITIES_SCENARIOS,
  RADAR_CARD_SCENARIOS,
  THESIS_HEALTH_SCENARIOS,
  WAVJOR_IS_WATCHING_SCENARIOS,
  WHAT_MATTERS_SCENARIOS,
  WHILE_YOU_WERE_AWAY_SCENARIOS,
  type DailyBriefScenario,
  type OpportunitiesScenario,
  type PreviewScenario,
} from "@/app/dev/radar-preview/fixtures";
import { TodaySection } from "@/components/dashboard/today-section";
import { HUMAN_ACTION_LABEL } from "@/features/human-action-engine/types";
import { DrawerPreview } from "@/app/dev/radar-preview/drawer-preview";
import { collectEvidence } from "@/features/evidence-engine/collector";
import { buildEvidencePresentation } from "@/features/evidence-engine/presentation";
import { computeThesisHealth } from "@/features/evidence-engine/thesis-health";
import { computeFamilyStates } from "@/features/evidence-engine/family-state";
import { computeEvidenceCoverage } from "@/features/evidence-engine/coverage";
import { buildHealthPresentation } from "@/features/evidence-engine/health-presentation";
import type { EvidenceBundle } from "@/features/evidence-engine/types";

export const metadata: Metadata = { title: "Radar Preview (dev only)" };

/**
 * Radar Presentation Visual Verification Harness — SAFE LOCAL PREVIEW ONLY.
 *
 * Renders the REAL production Dashboard/Opportunities intelligence
 * components (`DailyBrief`/`IntelligenceSurface`/`WavjorRadar`/
 * `WhileYouWereAway`/`WavjorWatching`/`OpportunitiesFeed`) against
 * hand-built, deterministic local fixture data (`fixtures.ts`) — never JSX
 * copies, never a live engine run, never a Supabase read or write.
 * (Opportunities Page V1 added `OpportunitiesFeed`; Dashboard Daily Brief V1
 * added `DailyBrief`; the prior Dashboard V2 consolidation added
 * `IntelligenceSurface` coverage here.) The real `/opportunities` route
 * itself stays auth-gated and rollout-gated in production — this preview
 * bypasses only the session/action layer, never the presentation logic.
 *
 * PROVEN SAFE, not just assumed:
 * 1. `NODE_ENV !== "development"` hard-404s below — this route cannot be
 *    reached in a production build/deployment at all.
 * 2. `src/middleware.ts`'s matcher explicitly excludes every `dev/*` path
 *    (see its own `config.matcher`), so even in development this route
 *    never runs `updateSession()` — no Supabase Auth call of ANY kind
 *    (read or write) is made for this route, unlike every other page in
 *    this app.
 * 3. Every prop below is built ONLY from `fixtures.ts`'s hardcoded
 *    literals, piped through the real, pure, synchronous mapping functions
 *    (`radarToBackgroundItem`, `buildRadarIntelligencePresentation`,
 *    `buildRadarCandidates`, `dedupeCrossEngineBySymbol`) — none of these
 *    import Supabase, FMP, OpenAI, the Global Scanner, orchestration, or the
 *    alert-trigger engine. This file itself imports none of those either.
 *    `WHAT_MATTERS_SCENARIOS` skips the Brain entirely and hand-builds the
 *    `IntelligenceFinding[]` shape directly (see `fixtures.ts`'s own doc
 *    comment) — `IntelligenceSurface` itself never fetches anything.
 * 4. `WavjorWatching` reads `useAlertsStore` (Zustand) for its optional
 *    alert-rule rows — that store has no fetch/persist middleware of its
 *    own (see `stores/alerts-store.ts`) and is only ever hydrated by
 *    `(app)/layout.tsx`, which this route (living outside the `(app)`
 *    route group) never renders — so it stays at its default empty
 *    `rules: []`, never touching Supabase.
 * 5. `IntelligenceSurface`'s AI-explanation drawer only fires a server
 *    action from an explicit, user-triggered button click inside a closed-
 *    by-default `Sheet` — never on mount, matching this app's "explicit
 *    generation only" cost discipline. Nothing on this page fetches on load.
 */
export default function RadarPreviewPage() {
  if (process.env.NODE_ENV !== "development") {
    notFound();
  }

  // Always-On Fix V1 — fixed fixture clock, never `new Date()`: every
  // scenario below must render identically on every load, same discipline
  // as `ORCH_FIXTURE_NOW` in the background-orchestration test fixtures.
  const ALWAYS_ON_NOW = "2026-08-14T12:00:00.000Z";
  const ALWAYS_ON_STATUS_SCENARIOS = [
    { label: "A. ACTIVE", status: deriveWavjorActivityStatus({ lastCheckedAt: "2026-08-14T11:56:00.000Z", now: ALWAYS_ON_NOW }) },
    { label: "B. DELAYED", status: deriveWavjorActivityStatus({ lastCheckedAt: "2026-08-14T11:33:00.000Z", now: ALWAYS_ON_NOW }) },
    { label: "C. STALE", status: deriveWavjorActivityStatus({ lastCheckedAt: "2026-08-14T11:00:00.000Z", now: ALWAYS_ON_NOW }) },
    { label: "D. UNAVAILABLE", status: deriveWavjorActivityStatus({ lastCheckedAt: null, now: ALWAYS_ON_NOW }) },
  ];
  const usEquitiesClosedSessions = resolveMultiMarketSessionStatus(new Date("2026-08-14T23:00:00.000Z"));
  const MARKET_STATUS_SCENARIOS = [
    {
      label: "US equities closed",
      copy: buildMarketStatusCopy({ sessions: usEquitiesClosedSessions, hasTrackedAssets: true, cryptoOnly: false }),
    },
    {
      label: "Crypto trading",
      copy: buildMarketStatusCopy({ sessions: usEquitiesClosedSessions, hasTrackedAssets: true, cryptoOnly: true }),
    },
  ];

  const monitoringStatus: BackgroundMonitoringStatus = {
    status: "HEALTHY",
    lastCheckedAt: "2026-08-13T18:00:00.000Z",
    monitoredAssetCount: 8,
    coverage: { marketData: "AVAILABLE", fundamentals: "AVAILABLE", newsEvents: "LIMITED" },
    hasReliableFindings: true,
  };

  function toItemAndPresentation(scenario: PreviewScenario): {
    item: BackgroundIntelligenceItem;
    presentation: RadarIntelligencePresentation;
  } {
    const item: BackgroundIntelligenceItem = {
      ...radarToBackgroundItem(scenario.record),
      isNewSinceLastVisit: true,
    };
    const presentation = buildRadarIntelligencePresentation(scenario.record);
    return { item, presentation };
  }

  const radarSections = RADAR_CARD_SCENARIOS.map((scenario) => {
    const { item, presentation } = toItemAndPresentation(scenario);
    const candidates = buildRadarCandidates({
      backgroundRadarItems: [item],
      context: null,
      excludeFindingIds: new Set(),
    });
    return { scenario, candidates, presentations: { [item.id]: presentation } };
  });

  const awayPairs = WHILE_YOU_WERE_AWAY_SCENARIOS.map(toItemAndPresentation);
  const awayItems = awayPairs.map((pair) => pair.item);
  const awayPresentations = Object.fromEntries(
    awayPairs.map((pair) => [pair.item.id, pair.presentation]),
  );

  // Dashboard V2 consolidation — proves `dedupeCrossEngineBySymbol()` really
  // suppresses a legacy Signal-origin duplicate for the same symbol as a
  // richer V2 radar transition, using the real production function (not a
  // reimplementation) over a raw candidate list that deliberately includes
  // both.
  const rawAwayItemsWithLegacyDuplicate = [...awayItems, LEGACY_DUPLICATE_SIGNAL_ITEM];
  const dedupedAwayItems = dedupeCrossEngineBySymbol(rawAwayItemsWithLegacyDuplicate);

  const watchingPairs = WAVJOR_IS_WATCHING_SCENARIOS.map(toItemAndPresentation);
  const watchingItems = watchingPairs.map((pair) => pair.item);
  const watchingPresentations = Object.fromEntries(
    watchingPairs.map((pair) => [pair.item.id, pair.presentation]),
  );

  // Today's Brief — Dashboard V2 consolidation. Each scenario's raw
  // `RadarSituationRecord`s are piped through the exact same real,
  // synchronous mapping functions every section above already uses
  // (`radarToBackgroundItem`, `buildRadarIntelligencePresentation`), then
  // through the real `buildDailyBrief()` composition — never a hand-built
  // `DailyBrief` object, never a second synthesis implementation.
  function recordsToItemsAndPresentations(records: RadarSituationRecord[]): {
    items: BackgroundIntelligenceItem[];
    presentations: Record<string, RadarIntelligencePresentation>;
  } {
    const items = records.map((record) => ({
      ...radarToBackgroundItem(record),
      isNewSinceLastVisit: true,
    }));
    const presentations = Object.fromEntries(
      records.map((record) => [record.radarSituationId, buildRadarIntelligencePresentation(record)]),
    );
    return { items, presentations };
  }

  const dailyBriefSections = DAILY_BRIEF_SCENARIOS.map((scenario: DailyBriefScenario) => {
    const away = recordsToItemsAndPresentations(scenario.whileYouWereAwayRecords);
    const radar = recordsToItemsAndPresentations(scenario.radarHighlightRecords);
    const background: BackgroundIntelligenceForDashboard = {
      whileYouWereAway: away.items,
      wavjorIsWatching: [],
      radarHighlights: radar.items,
      radarPresentations: { ...away.presentations, ...radar.presentations },
      hasAnyBackgroundHistory: scenario.hasAnyBackgroundHistory,
      unavailable: scenario.unavailable,
      monitoringStatus: scenario.monitoringStatus ?? NEVER_RUN_MONITORING_STATUS,
    };
    const brief = buildDailyBrief(scenario.whatMattersFindings, background);
    return { scenario, brief, presentations: background.radarPresentations };
  });

  // Opportunities Page V1 — the exact same real, pure `queryDiscoveryFeed()`
  // + `buildRadarIntelligencePresentation()` chain `service.ts` uses in
  // production, run here over hand-built fixture records only. Mirrors
  // `service.ts`'s own Featured-exclusion rule (Opportunities Quality/UX
  // V1) — every dev scenario here is an unfiltered view, so a Featured
  // record is always excluded from the regular query set, exactly like the
  // real default (unfiltered) production view.
  function toOpportunityItems(scenario: OpportunitiesScenario): {
    items: OpportunityItem[];
    featured: OpportunityItem | null;
  } {
    const feedRecords = scenario.featured
      ? scenario.records.filter((record) => record.radarSituationId !== scenario.featured!.radarSituationId)
      : scenario.records;
    const page = queryDiscoveryFeed(feedRecords);
    const items: OpportunityItem[] = page.items.map((entry) => ({
      ...entry,
      presentation: buildRadarIntelligencePresentation(entry.situation),
      tier: classifyPresentationTier(entry.situation),
      fusedSignalCount: 1,
      supportingSignals: [],
      cautionSignals: [],
    }));
    const featured: OpportunityItem | null = scenario.featured
      ? {
          situation: scenario.featured,
          tier: classifyPresentationTier(scenario.featured),
          fusedSignalCount: 1,
          supportingSignals: [],
          cautionSignals: [],
          globalRank: null,
          globalScore: scenario.featured.decisionGuidance?.setupQuality.score ?? null,
          personalRank: null,
          personalScore: scenario.featured.decisionGuidance?.actionConfidence.score ?? null,
          presentation: buildRadarIntelligencePresentation(scenario.featured),
        }
      : null;
    return { items, featured };
  }

  const opportunitiesSections = OPPORTUNITIES_SCENARIOS.map((scenario) => ({
    scenario,
    ...toOpportunityItems(scenario),
  }));

  // Evidence Engine V2.1 Phase 44 — the real `collectEvidence()` /
  // `buildEvidencePresentation()` pipeline over hand-built fixtures (never
  // `evidence-engine/test-fixtures.ts`, see `fixtures.ts`'s own doc comment
  // on why this route never imports test-only builders). Zero provider
  // calls: every input is a fixture literal, the same fixed
  // `ALWAYS_ON_NOW` clock every other section on this page already uses.
  const evidenceSections = EVIDENCE_ENGINE_SCENARIOS.map((scenario) => {
    const bundle = collectEvidence({
      assetSymbol: scenario.assetSymbol,
      now: ALWAYS_ON_NOW,
      causeSnapshot: scenario.causeSnapshot,
      causeObservedAt: ALWAYS_ON_NOW,
      personalRelevance: scenario.personalRelevance,
    });
    return { scenario, bundle, presentation: buildEvidencePresentation(bundle) };
  });

  // Evidence Engine V2.2 Phase 47 — the real `computeThesisHealth()` /
  // `buildHealthPresentation()` pipeline over hand-built fixtures (never
  // `evidence-engine/test-fixtures.ts`; see `fixtures.ts`'s own doc comment).
  // Every number was verified against real computed output before being
  // hardcoded into `fixtures.ts` — zero provider calls, zero LLM calls.
  const thesisHealthSections = THESIS_HEALTH_SCENARIOS.map((scenario) => {
    const bundle: EvidenceBundle = {
      assetSymbol: "PREVIEW",
      asOf: ALWAYS_ON_NOW,
      items: scenario.currentItems,
      coverage: computeEvidenceCoverage(scenario.currentItems),
      provenanceSummary: {
        liveCount: scenario.currentItems.length,
        simulatedCount: 0,
        totalCount: scenario.currentItems.length,
      },
      version: 1,
    };
    const health = computeThesisHealth(bundle, scenario.horizon, scenario.previous);
    const familyStates = computeFamilyStates(scenario.currentItems);
    return { scenario, health, presentation: buildHealthPresentation(health, familyStates) };
  });

  // Decision Guidance V2 — Human Action Engine Phase 57. SHADOW MODE: the
  // real buildHumanActionDecision() pipeline over fixture inputs (never
  // human-action-engine/test-fixtures.ts). Zero provider calls.
  const humanActionSections = buildHumanActionPreviewDecisions();

  // Action-First UX V1 Phase 51 — INTEGRATED examples through the REAL
  // production components. `ACTION_FIRST_PRESENTATIONS` already carries the
  // real `humanAction`/`thesisHealth` fields computed via the production
  // bridge; this just re-derives the id->presentation map + RadarCandidate[]
  // the real `WavjorRadar`/`OpportunitiesFeed` components expect, the exact
  // same shape every other section on this page already builds.
  function candidatesFor(records: RadarSituationRecord[], byId: Record<string, RadarIntelligencePresentation>) {
    const items = records.map((record) => ({ ...radarToBackgroundItem(record), isNewSinceLastVisit: true }));
    const candidates = buildRadarCandidates({ backgroundRadarItems: items, context: null, excludeFindingIds: new Set() });
    return { candidates, presentations: byId };
  }

  const actionFirstDashboardPresentations: Record<string, RadarIntelligencePresentation> = {
    [ACTION_FIRST_DASHBOARD_RECORDS[0].radarSituationId]: ACTION_FIRST_PRESENTATIONS.ownedHealthy,
    [ACTION_FIRST_DASHBOARD_RECORDS[1].radarSituationId]: ACTION_FIRST_PRESENTATIONS.unownedStrong,
  };
  const actionFirstDashboard = candidatesFor(ACTION_FIRST_DASHBOARD_RECORDS, actionFirstDashboardPresentations);

  const actionFirstWaitPresentations: Record<string, RadarIntelligencePresentation> = {
    [ACTION_FIRST_WAIT_RECORDS[0].radarSituationId]: ACTION_FIRST_PRESENTATIONS.unownedWeak,
  };
  const actionFirstWait = candidatesFor(ACTION_FIRST_WAIT_RECORDS, actionFirstWaitPresentations);

  const actionFirstNoAction = candidatesFor(ACTION_FIRST_NO_ACTION_RECORDS, {});

  const actionFirstOpportunityItems: OpportunityItem[] = [
    { situation: ACTION_FIRST_OPPORTUNITIES_RECORDS[0], globalRank: 1, globalScore: 91, personalRank: 1, personalScore: 84, presentation: ACTION_FIRST_PRESENTATIONS.unownedStrong, tier: "PRIMARY", fusedSignalCount: 1, supportingSignals: [], cautionSignals: [] },
    { situation: ACTION_FIRST_OPPORTUNITIES_RECORDS[1], globalRank: 2, globalScore: 40, personalRank: 2, personalScore: 44, presentation: ACTION_FIRST_PRESENTATIONS.unownedWeak, tier: "EARLY_SIGNAL", fusedSignalCount: 1, supportingSignals: [], cautionSignals: [] },
    { situation: ACTION_FIRST_OPPORTUNITIES_RECORDS[2], globalRank: 3, globalScore: 78, personalRank: 3, personalScore: 60, presentation: ACTION_FIRST_PRESENTATIONS.riskMismatch, tier: "PRIMARY", fusedSignalCount: 1, supportingSignals: [], cautionSignals: [] },
  ];

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-16 px-6 py-10">
      <div className="border-gold/30 bg-gold/5 flex flex-col gap-1 rounded-xl border p-4">
        <p className="text-gold text-xs font-bold tracking-[0.14em] uppercase">
          Development-only preview
        </p>
        <p className="text-muted-foreground text-sm leading-relaxed">
          Renders the real Dashboard Radar components against static local
          fixtures. No Supabase reads/writes, no provider calls — see this
          page&apos;s own doc comment for exactly why.
        </p>
      </div>

      <div className="flex flex-col gap-4">
        <h1 className="text-foreground text-lg font-bold">
          Always-On Status — per-scenario (Always-On Fix V1)
        </h1>
        <p className="text-muted-foreground max-w-2xl text-sm leading-relaxed">
          Every case below is a pure function of a fixed fixture timestamp/clock — zero DB reads,
          zero provider calls, same discipline as every other section on this page.
        </p>
        <div className="flex flex-col gap-3">
          {ALWAYS_ON_STATUS_SCENARIOS.map((scenario) => (
            <div key={scenario.label} className="flex items-center gap-3">
              <span className="text-muted-foreground w-28 shrink-0 text-xs font-semibold tracking-[0.1em] uppercase">
                {scenario.label}
              </span>
              <WavjorActivityIndicator status={scenario.status} />
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.1em] uppercase">
            Multi-market session copy
          </p>
          {MARKET_STATUS_SCENARIOS.map((scenario) => (
            <div key={scenario.label} className="flex items-center gap-3 text-sm">
              <span className="text-muted-foreground w-40 shrink-0 text-xs">{scenario.label}</span>
              <span className="text-foreground/85">{scenario.copy ?? "(omitted — no tracked assets)"}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-10">
        <h1 className="text-foreground text-lg font-bold">Evidence Engine V2.1 — per-scenario</h1>
        <p className="text-muted-foreground max-w-2xl text-sm leading-relaxed">
          The real <code>collectEvidence()</code> / <code>buildEvidencePresentation()</code> pipeline over fixture
          Cause Attribution + Personal Relevance data — zero provider calls, zero final agreement score (that&apos;s
          V2.2&apos;s job).
        </p>
        {evidenceSections.map(({ scenario, bundle, presentation }) => (
          <div key={scenario.key} className="border-border/60 flex flex-col gap-3 rounded-xl border p-4">
            <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
              Scenario {scenario.key} — {scenario.label}
            </p>
            <p className="text-foreground/70 text-xs">
              {bundle.coverage.independentFamilyCount} independent families · {bundle.items.length} evidence items ·{" "}
              {bundle.provenanceSummary.liveCount} live / {bundle.provenanceSummary.simulatedCount} simulated
            </p>
            {(
              [
                ["STRONG EVIDENCE", presentation.strongEvidence],
                ["SUPPORTING", presentation.supporting],
                ["CONTRADICTING", presentation.contradicting],
                ["MISSING", presentation.missing],
              ] as const
            ).map(([bucketLabel, lines]) =>
              lines.length === 0 ? null : (
                <div key={bucketLabel} className="flex flex-col gap-1">
                  <p className="text-muted-foreground text-[11px] font-bold tracking-[0.1em] uppercase">
                    {bucketLabel}
                  </p>
                  <ul className="flex flex-col gap-1">
                    {lines.map((line, index) => (
                      <li key={`${line.family}-${index}`} className="text-foreground/85 text-sm">
                        <span className="text-muted-foreground">[{line.family}]</span> {line.text}
                      </li>
                    ))}
                  </ul>
                </div>
              ),
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-10">
        <h1 className="text-foreground text-lg font-bold">Evidence Engine V2.2 — Thesis Health per-scenario</h1>
        <p className="text-muted-foreground max-w-2xl text-sm leading-relaxed">
          The real <code>computeThesisHealth()</code> / <code>buildHealthPresentation()</code> pipeline — SHADOW MODE
          only, nothing in production reads this. Agreement, contradiction severity, and trend, all deterministic.
        </p>
        {thesisHealthSections.map(({ scenario, health, presentation }) => (
          <div key={scenario.key} className="border-border/60 flex flex-col gap-2 rounded-xl border p-4">
            <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
              Scenario {scenario.key} — {scenario.label}
            </p>
            <p className="text-foreground text-base font-bold">{presentation.headline}</p>
            <p className="text-foreground/70 text-xs">
              Agreement: {health.agreement.band} · Coverage: {health.coverage.independentFamilyCount} families ·
              Contradiction: {health.contradiction.severity} · Invalidation risk: {presentation.invalidationRisk}
            </p>
            {presentation.supporting.length > 0 && (
              <div className="flex flex-col gap-1">
                <p className="text-muted-foreground text-[11px] font-bold tracking-[0.1em] uppercase">Supporting</p>
                <ul className="flex flex-col gap-1">
                  {presentation.supporting.map((line, index) => (
                    <li key={`${line.family}-${index}`} className="text-foreground/85 text-sm">✓ {line.text}</li>
                  ))}
                </ul>
              </div>
            )}
            {presentation.weakening.length > 0 && (
              <div className="flex flex-col gap-1">
                <p className="text-muted-foreground text-[11px] font-bold tracking-[0.1em] uppercase">Weakening</p>
                <ul className="flex flex-col gap-1">
                  {presentation.weakening.map((line, index) => (
                    <li key={`${line.family}-${index}`} className="text-foreground/85 text-sm">↓ {line.text}</li>
                  ))}
                </ul>
              </div>
            )}
            {presentation.criticalContradictions.length > 0 && (
              <div className="flex flex-col gap-1">
                <p className="text-muted-foreground text-[11px] font-bold tracking-[0.1em] uppercase">
                  Critical contradictions
                </p>
                <ul className="flex flex-col gap-1">
                  {presentation.criticalContradictions.map((line, index) => (
                    <li key={`${line.family}-${index}`} className="text-sm text-red-400">⚠ {line.text}</li>
                  ))}
                </ul>
              </div>
            )}
            {presentation.reasons.length > 0 && (
              <div className="flex flex-col gap-1">
                <p className="text-muted-foreground text-[11px] font-bold tracking-[0.1em] uppercase">Why it changed</p>
                <ul className="flex flex-col gap-1">
                  {presentation.reasons.map((reason, index) => (
                    <li key={index} className="text-foreground/85 text-sm">{reason}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-10">
        <h1 className="text-foreground text-lg font-bold">Decision Guidance V2 — Human Action Engine (SHADOW MODE)</h1>
        <p className="text-muted-foreground max-w-2xl text-sm leading-relaxed">
          The real <code>buildHumanActionDecision()</code> pipeline — nothing in production reads this yet. Every
          decision is deterministic: market thesis + evidence + your profile + your position, never a raw enum.
        </p>
        {humanActionSections.map(({ scenario, decision }) => (
          <div key={scenario.key} className="border-border/60 flex flex-col gap-2 rounded-xl border p-4">
            <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
              Scenario {scenario.key} — {scenario.label}
            </p>
            <p className="text-foreground text-base font-bold">{HUMAN_ACTION_LABEL[decision.action]}</p>
            <p className="text-foreground/70 text-xs">
              Confidence: {decision.confidence} · Urgency: {decision.urgency}
              {decision.criticalOverrideApplied ? " · Critical override" : ""}
              {decision.stabilityHeld ? " · Held by stability" : ""}
              {decision.technicalConflict ? ` · Technical guidance conflict (${decision.technicalGuidance})` : ""}
            </p>
            <p className="text-foreground/85 text-sm">{decision.reason}</p>
            {decision.supportingReasons.length > 0 && (
              <div className="flex flex-col gap-1">
                <p className="text-muted-foreground text-[11px] font-bold tracking-[0.1em] uppercase">Why</p>
                <ul className="flex flex-col gap-1">
                  {decision.supportingReasons.map((r, index) => (
                    <li key={index} className="text-foreground/85 text-sm">✓ {r.text}</li>
                  ))}
                </ul>
              </div>
            )}
            {decision.cautionReasons.length > 0 && (
              <div className="flex flex-col gap-1">
                <p className="text-muted-foreground text-[11px] font-bold tracking-[0.1em] uppercase">Caution</p>
                <ul className="flex flex-col gap-1">
                  {decision.cautionReasons.map((r, index) => (
                    <li key={index} className="text-sm text-amber-500">⚠ {r.text}</li>
                  ))}
                </ul>
              </div>
            )}
            {decision.watchNext.length > 0 && (
              <div className="flex flex-col gap-1">
                <p className="text-muted-foreground text-[11px] font-bold tracking-[0.1em] uppercase">Watch next</p>
                <ul className="flex flex-col gap-1">
                  {decision.watchNext.map((text, index) => (
                    <li key={index} className="text-foreground/85 text-sm">{text}</li>
                  ))}
                </ul>
              </div>
            )}
            {decision.whatWouldChangeDecision.length > 0 && (
              <div className="flex flex-col gap-1">
                <p className="text-muted-foreground text-[11px] font-bold tracking-[0.1em] uppercase">
                  What would change this
                </p>
                <ul className="flex flex-col gap-1">
                  {decision.whatWouldChangeDecision.map((text, index) => (
                    <li key={index} className="text-foreground/85 text-sm">{text}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-10">
        <h1 className="text-foreground text-lg font-bold">
          Action-First UX V1 — integrated, real components
        </h1>
        <p className="text-muted-foreground max-w-2xl text-sm leading-relaxed">
          Every scenario below renders the REAL <code>WavjorRadar</code>/<code>OpportunitiesFeed</code>/
          <code>RadarIntelligenceDrawer</code> components with real <code>humanAction</code> presentations —
          no alternate preview-only design system.
        </p>

        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
            A. Dashboard — owned position + strong new opportunity
          </p>
          <WavjorRadar candidates={actionFirstDashboard.candidates} presentations={actionFirstDashboard.presentations} />
        </div>

        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
            B. Dashboard — no action needed (real empty state)
          </p>
          <WavjorRadar candidates={actionFirstNoAction.candidates} presentations={actionFirstNoAction.presentations} />
        </div>

        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
            C. Opportunities — Consider buying / Wait / Stay away
          </p>
          <OpportunitiesFeed
            items={actionFirstOpportunityItems}
            featured={null}
            hasMore={false}
            nextPageUrl="/opportunities"
            totalMatching={actionFirstOpportunityItems.length}
            hasActiveFilters={false}
            isFiltered={false}
            clearFiltersUrl="/opportunities"
          />
        </div>

        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
            D. Radar — Wait, low evidence (shown here without Phase 8 Dashboard suppression applied — a real Dashboard render would suppress this exact card; it still surfaces in Opportunities → Early Signals, shown above in C)
          </p>
          <WavjorRadar candidates={actionFirstWait.candidates} presentations={actionFirstWait.presentations} />
        </div>

        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
            E. Drawer — Consider reducing
          </p>
          <DrawerPreview presentation={ACTION_FIRST_DRAWER_PRESENTATIONS.reducing} />
        </div>

        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
            F. Drawer — Consider selling (critical override)
          </p>
          <DrawerPreview presentation={ACTION_FIRST_DRAWER_PRESENTATIONS.selling} />
        </div>

        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
            F2. Drawer — News/Catalyst section, confirmed catalyst with real source (News Intelligence V2)
          </p>
          <DrawerPreview presentation={ACTION_FIRST_DRAWER_PRESENTATIONS.newsWithCatalyst} />
        </div>

        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
            G. Incomplete profile — strong setup still resolves to Wait
          </p>
          <WavjorRadar
            candidates={candidatesFor([ACTION_FIRST_DASHBOARD_RECORDS[1]], { [ACTION_FIRST_DASHBOARD_RECORDS[1].radarSituationId]: ACTION_FIRST_PRESENTATIONS.incompleteProfile }).candidates}
            presentations={{ [ACTION_FIRST_DASHBOARD_RECORDS[1].radarSituationId]: ACTION_FIRST_PRESENTATIONS.incompleteProfile }}
          />
        </div>

        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
            H. Unknown cost basis — caution reason renders regardless of the final action
          </p>
          <WavjorRadar
            candidates={candidatesFor([ACTION_FIRST_DASHBOARD_RECORDS[0]], { [ACTION_FIRST_DASHBOARD_RECORDS[0].radarSituationId]: ACTION_FIRST_PRESENTATIONS.unknownCostBasis }).candidates}
            presentations={{ [ACTION_FIRST_DASHBOARD_RECORDS[0].radarSituationId]: ACTION_FIRST_PRESENTATIONS.unknownCostBasis }}
          />
        </div>

        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
            I. Production Decision Consistency Fix — ONDS, the exact reported bug: owned, strong-looking record
            (Setup 97 · Action Confidence 83 · thesis Confirmed) but a persisted CONSIDER_SELLING snapshot
            (Weak · Stable, 36% confidence). Every surface below must agree on &quot;Consider selling&quot; —
            never Wait, never Strong/Stable.
          </p>
          <div className="flex flex-col gap-2">
            <p className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
              I-a. Dashboard Today
            </p>
            <TodaySection today={CROSS_SURFACE_ONDS_TODAY} presentations={{ [CROSS_SURFACE_ONDS_RECORDS[0].radarSituationId]: CROSS_SURFACE_ONDS_PRESENTATION }} />
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
              I-b. Wavjor Radar card
            </p>
            <WavjorRadar
              candidates={candidatesFor(CROSS_SURFACE_ONDS_RECORDS, { [CROSS_SURFACE_ONDS_RECORDS[0].radarSituationId]: CROSS_SURFACE_ONDS_PRESENTATION }).candidates}
              presentations={{ [CROSS_SURFACE_ONDS_RECORDS[0].radarSituationId]: CROSS_SURFACE_ONDS_PRESENTATION }}
            />
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
              I-c. Opportunity card
            </p>
            <OpportunitiesFeed
              items={[CROSS_SURFACE_ONDS_OPPORTUNITY_ITEM]}
              featured={null}
              hasMore={false}
              nextPageUrl="/opportunities"
              totalMatching={1}
              hasActiveFilters={false}
              isFiltered={false}
              clearFiltersUrl="/opportunities"
            />
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
              I-d. Intelligence Drawer
            </p>
            <DrawerPreview presentation={CROSS_SURFACE_ONDS_PRESENTATION} />
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
            J. Five-second comprehension test — ACTION / WHY / DECISION BASIS / CONFIDENCE / WHAT WOULD CHANGE,
            all visible in the Drawer before reading any technical evidence. AAPL is a real critical-override
            sell at 0% confidence (must show &quot;Critical override&quot;, never bare &quot;0%&quot;). TSLA is
            a recovered Hold. SPCX is a calm, healthy Hold.
          </p>
          <div className="flex flex-col gap-2">
            <p className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
              J-a. AAPL — critical override
            </p>
            <DrawerPreview presentation={FIVE_SECOND_TEST_AAPL} />
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
              J-b. TSLA — recovered to Hold
            </p>
            <DrawerPreview presentation={FIVE_SECOND_TEST_TSLA} />
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
              J-c. SPCX — calm Hold
            </p>
            <DrawerPreview presentation={FIVE_SECOND_TEST_SPCX} />
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-10">
        <h1 className="text-foreground text-lg font-bold">Today&apos;s Brief — per-scenario</h1>
        {dailyBriefSections.map(({ scenario, brief, presentations }) => (
          <div key={scenario.key} className="flex flex-col gap-3">
            <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
              Scenario {scenario.key} — {scenario.label}
            </p>
            <DailyBrief brief={brief} presentations={presentations} />
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-10">
        <h1 className="text-foreground text-lg font-bold">Opportunities — per-scenario</h1>

        <div className="flex flex-col gap-4">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
            Filter controls — labeled, no ambiguous &quot;any&quot; row (Opportunities Quality/UX V1)
          </p>
          <OpportunityScopeTabs state={parseOpportunitiesUrlState({})} />
          <OpportunityFilters state={parseOpportunitiesUrlState({})} />
        </div>

        {opportunitiesSections.map(({ scenario, items, featured }) => (
          <div key={scenario.key} className="flex flex-col gap-3">
            <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
              Scenario {scenario.key} — {scenario.label}
            </p>
            <OpportunitiesFeed
              items={items}
              featured={featured}
              hasMore={false}
              nextPageUrl="/opportunities"
              totalMatching={items.length}
              hasActiveFilters={scenario.isFiltered}
              isFiltered={scenario.isFiltered}
              clearFiltersUrl="/opportunities"
            />
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3">
        <h1 className="text-foreground text-lg font-bold">What Matters to You Today</h1>
        <IntelligenceSurface findings={WHAT_MATTERS_SCENARIOS} hasError={false} />
      </div>

      <div className="flex flex-col gap-10">
        <h1 className="text-foreground text-lg font-bold">Wavjor Radar — per-scenario cards</h1>
        {radarSections.map(({ scenario, candidates, presentations }) => (
          <div key={scenario.key} className="flex flex-col gap-3">
            <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
              Scenario {scenario.key} — {scenario.label}
            </p>
            <WavjorRadar candidates={candidates} presentations={presentations} />
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3">
        <h1 className="text-foreground text-lg font-bold">While You Were Away</h1>
        <WhileYouWereAway
          items={awayItems}
          monitoringStatus={monitoringStatus}
          presentations={awayPresentations}
        />
      </div>

      <div className="flex flex-col gap-3">
        <h1 className="text-foreground text-lg font-bold">
          While You Were Away — cross-engine duplicate suppression (SMCI)
        </h1>
        <p className="text-muted-foreground text-sm leading-relaxed">
          Raw candidates: {rawAwayItemsWithLegacyDuplicate.length} (includes a legacy-style
          &quot;SMCI: improving outlook&quot; signal item for the same symbol as the real SMCI
          radar transition below). After <code>dedupeCrossEngineBySymbol()</code>:{" "}
          {dedupedAwayItems.length} — the legacy duplicate is suppressed, the richer radar
          transition wins.
        </p>
        <WhileYouWereAway
          items={dedupedAwayItems}
          monitoringStatus={monitoringStatus}
          presentations={awayPresentations}
        />
      </div>

      <div className="flex flex-col gap-3">
        <h1 className="text-foreground text-lg font-bold">Wavjor Is Watching</h1>
        <WavjorWatching backgroundItems={watchingItems} presentations={watchingPresentations} />
      </div>
    </div>
  );
}
