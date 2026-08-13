/**
 * Today's Brief — Dashboard V2 consolidation. The synthesis/composition
 * layer that sits directly after "Portfolio Right Now" and answers "what's
 * the story today?" before the user reads any individual section below it.
 * Deliberately NOT a new intelligence engine: every field here is derived
 * from the exact same already-computed `IntelligenceFinding[]` ("What
 * Matters") and `BackgroundIntelligenceForDashboard` ("While You Were
 * Away"/"Wavjor Radar"/"Wavjor Is Watching") the rest of the Dashboard
 * already fetched — see `daily-brief-helpers.ts`'s `buildDailyBrief()`.
 */

export type DailyBriefHighlight = {
  /** Stable, React-key-safe — never shown to the user. */
  id: string;
  /** One deterministic, human-readable sentence — never a raw enum, never a fabricated fact. */
  text: string;
  symbol: string | null;
  /** `/assets/<symbol>` or `/portfolio` when a real link exists, else `null`. */
  href: string | null;
  /** Non-null only for a radar-origin highlight with a real `RadarIntelligencePresentation` — lets the UI open the existing `RadarIntelligenceDrawer` instead of duplicating detail logic. */
  presentationId: string | null;
};

export type DailyBriefChangeStats = {
  strengthenedCount: number;
  weakenedCount: number;
  invalidatedCount: number;
  newOpportunityCount: number;
};

/**
 * Mirrors `WhileYouWereAwayDisplayState`'s honesty discipline: `"quiet"` is
 * an unqualified "nothing major changed" claim (data is trustworthy, there
 * just isn't a story today), `"unavailable"`/`"starting"` are distinct
 * "Wavjor couldn't check" / "no history yet" states that must never be
 * dressed up as a calm market.
 */
export type DailyBriefDisplayState = "brief" | "quiet" | "unavailable" | "starting";

export type DailyBrief = {
  displayState: DailyBriefDisplayState;
  /** Always a real, complete sentence appropriate to `displayState` — never empty, never a template placeholder. */
  lead: string;
  /** Ranked highest-priority-first, capped at `MAX_DAILY_BRIEF_HIGHLIGHTS`. Empty outside `"brief"`. */
  highlights: DailyBriefHighlight[];
  /** Always present; all-zero when nothing changed. */
  changeStats: DailyBriefChangeStats;
  /** "2 strengthened · 1 weakened · 3 new opportunities" — `null` when every count is zero (nothing to report since last visit). */
  sinceLastVisitLine: string | null;
  /** A real, deterministic "Wavjor is watching: ..." trailing line derived from the top-ranked highlight's own `RadarIntelligencePresentation.watchNext`, or `null` when no selected highlight has one. */
  watchNextLine: string | null;
  /** Opportunities Page V1 — `/opportunities?scope=broader` when `changeStats.newOpportunityCount > 0`, else `null`. A small contextual action, never a link on the whole Brief (Phase 31). */
  opportunitiesLink: string | null;
  /** The freshest relevant persisted intelligence timestamp (`BackgroundMonitoringStatus.lastCheckedAt`) — never the browser's current time. `null` only when `displayState` is `"starting"`/`"unavailable"`. */
  generatedAt: string | null;
};
