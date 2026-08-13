import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { WavjorRadar } from "@/components/dashboard/wavjor-radar";
import { buildRadarCandidates } from "@/components/dashboard/wavjor-radar-helpers";
import { WhileYouWereAway } from "@/components/dashboard/while-you-were-away";
import { WavjorWatching } from "@/components/dashboard/wavjor-watching";
import { radarToBackgroundItem } from "@/features/background-intelligence/presentation";
import { buildRadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";
import type { BackgroundIntelligenceItem, BackgroundMonitoringStatus } from "@/features/background-intelligence/types";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";
import {
  RADAR_CARD_SCENARIOS,
  WAVJOR_IS_WATCHING_SCENARIOS,
  WHILE_YOU_WERE_AWAY_SCENARIOS,
  type PreviewScenario,
} from "@/app/dev/radar-preview/fixtures";

export const metadata: Metadata = { title: "Radar Preview (dev only)" };

/**
 * Radar Presentation Visual Verification Harness — SAFE LOCAL PREVIEW ONLY.
 *
 * Renders the REAL production Dashboard Radar components
 * (`WavjorRadar`/`WhileYouWereAway`/`WavjorWatching`) against hand-built,
 * deterministic local fixture data (`fixtures.ts`) — never JSX copies,
 * never a live engine run, never a Supabase read or write.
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
 *    `buildRadarCandidates`) — none of these import Supabase, FMP, OpenAI,
 *    the Global Scanner, orchestration, or the alert-trigger engine. This
 *    file itself imports none of those either.
 * 4. `WavjorWatching` reads `useAlertsStore` (Zustand) for its optional
 *    alert-rule rows — that store has no fetch/persist middleware of its
 *    own (see `stores/alerts-store.ts`) and is only ever hydrated by
 *    `(app)/layout.tsx`, which this route (living outside the `(app)`
 *    route group) never renders — so it stays at its default empty
 *    `rules: []`, never touching Supabase.
 */
export default function RadarPreviewPage() {
  if (process.env.NODE_ENV !== "development") {
    notFound();
  }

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

  const watchingPairs = WAVJOR_IS_WATCHING_SCENARIOS.map(toItemAndPresentation);
  const watchingItems = watchingPairs.map((pair) => pair.item);
  const watchingPresentations = Object.fromEntries(
    watchingPairs.map((pair) => [pair.item.id, pair.presentation]),
  );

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
        <h1 className="text-foreground text-lg font-bold">Wavjor Is Watching</h1>
        <WavjorWatching
          backgroundItems={watchingItems}
          monitoringStatus={monitoringStatus}
          presentations={watchingPresentations}
        />
      </div>
    </div>
  );
}
