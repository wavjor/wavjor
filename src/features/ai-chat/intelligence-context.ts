import type {
  FusedEvidence,
  FusedSituation,
  FusionAvailabilityMeta,
} from "@/features/intelligence-fusion/types";
import type { PersonalContextSituation } from "@/features/ai-analysis/types";

/**
 * Phase 5I — the deterministic Ask Wavjor intelligence adapter: selects a
 * BOUNDED, question-ranked subset of the already-built `FusedSituation`s
 * (5H) and translates every internal enum/reason-code into plain language
 * BEFORE anything reaches a provider. Zero LLM involvement, zero provider
 * calls, pure function — intent detection is conservative keyword/symbol
 * matching, never NLP.
 *
 * Why translation happens HERE (deterministically) and not in the model:
 * the causality/uncertainty/simulation discipline must not depend on a
 * model choosing to phrase things safely — the safe phrasing IS the data it
 * receives. `COMPANY_SPECIFIC` arrives as "the move appears specific to X
 * rather than its sector or the broader market"; a CO-OCCURRING event
 * arrives with "the available evidence does not establish that it caused
 * the move" already attached. Internal vocabulary (subjectKeys, refIds,
 * enum names) never crosses this boundary.
 */

// ---------------------------------------------------------------------------
// Bounds — reported in the phase report
// ---------------------------------------------------------------------------

export const MAX_ASK_FUSED_SITUATIONS = 4;
export const MAX_ASK_FACTS_PER_SITUATION = 5;
export const MAX_ASK_CAUTIONS_PER_SITUATION = 4;
export const MAX_ASK_DATA_LIMITATIONS = 3;

// ---------------------------------------------------------------------------
// Deterministic query classification (conservative — no NLP)
// ---------------------------------------------------------------------------

export type AskQueryClass = "ASSET" | "PORTFOLIO" | "MARKET" | "MACRO" | "GENERAL_WAVJOR";

const MACRO_QUERY_PATTERN =
  /\b(cpi|inflation|fed|federal reserve|interest rates?|rate cut|rate hike|unemployment|gdp|macro|yield curve|treasury)\b/i;
const MARKET_QUERY_PATTERN = /\b(market|markets|s&p|sp500|index|indices|sector|sectors)\b/i;
const PORTFOLIO_QUERY_PATTERN = /\b(portfolio|holdings?|positions?|my invest\w*)\b/i;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Extracts ticker symbols the question explicitly mentions — matched ONLY
 * against the bounded set of symbols the situations already concern (never
 * a global symbol lookup, so an arbitrary uppercase word can't become a
 * "queried asset"). Case-insensitive word-boundary match for symbols of 2+
 * characters; single-character symbols require an exact-case match ("A" the
 * stock must be typed as "A", or every "a" would match).
 */
export function extractQueriedSymbols(question: string, knownSymbols: string[]): string[] {
  const queried: string[] = [];
  for (const symbol of Array.from(new Set(knownSymbols)).sort()) {
    if (!symbol) continue;
    const pattern = new RegExp(
      `(^|[^A-Za-z0-9])${escapeRegExp(symbol)}([^A-Za-z0-9]|$)`,
      symbol.length >= 2 ? "i" : "",
    );
    if (pattern.test(question)) queried.push(symbol);
  }
  return queried;
}

export function classifyAskQuery(question: string, queriedSymbols: string[]): AskQueryClass {
  if (queriedSymbols.length > 0) return "ASSET";
  if (MACRO_QUERY_PATTERN.test(question)) return "MACRO";
  if (MARKET_QUERY_PATTERN.test(question)) return "MARKET";
  if (PORTFOLIO_QUERY_PATTERN.test(question)) return "PORTFOLIO";
  return "GENERAL_WAVJOR";
}

// ---------------------------------------------------------------------------
// Deterministic selection/ranking
// ---------------------------------------------------------------------------

const RELEVANCE_TIER_RANK: Record<FusedSituation["relevance"]["tier"], number> = {
  HOLDING: 3,
  WATCHLIST: 2,
  GENERAL: 1,
  NONE: 0,
};

function situationSymbols(situation: FusedSituation): string[] {
  const symbols = new Set(situation.affectedAssets);
  if (situation.primaryEntity) symbols.add(situation.primaryEntity);
  return Array.from(symbols);
}

function matchesQueried(situation: FusedSituation, queriedSymbols: string[]): boolean {
  const symbols = new Set(situationSymbols(situation));
  return queriedSymbols.some((symbol) => symbols.has(symbol));
}

function intentBoost(situation: FusedSituation, queryClass: AskQueryClass): number {
  if (queryClass === "MARKET") {
    return situation.situationType === "MARKET_MOVE" ||
      situation.situationType === "SECTOR_MOVE" ||
      situation.situationType === "MACRO_SHIFT"
      ? 1
      : 0;
  }
  if (queryClass === "MACRO") {
    return situation.situationType === "MACRO_SHIFT" ||
      situation.evidence.some((item) => item.family === "macro")
      ? 1
      : 0;
  }
  return 0;
}

/**
 * The ranking the phase specifies: explicitly queried asset first (a
 * general high-importance market situation can never crowd out the asset
 * the user actually asked about), then query-class fit, then personal
 * relevance tier, then objective importance, then deterministic confidence,
 * then id tie-break. Pure sort — no randomness, no recency (Fusion output
 * carries one shared clock per run).
 */
export function selectAskSituations(
  fusedSituations: FusedSituation[],
  question: string,
): { selected: FusedSituation[]; queriedSymbols: string[]; queryClass: AskQueryClass } {
  const knownSymbols = fusedSituations.flatMap(situationSymbols);
  const queriedSymbols = extractQueriedSymbols(question, knownSymbols);
  const queryClass = classifyAskQuery(question, queriedSymbols);

  const selected = [...fusedSituations]
    .sort((a, b) => {
      const queriedDelta =
        Number(matchesQueried(b, queriedSymbols)) - Number(matchesQueried(a, queriedSymbols));
      if (queriedDelta !== 0) return queriedDelta;
      const boostDelta = intentBoost(b, queryClass) - intentBoost(a, queryClass);
      if (boostDelta !== 0) return boostDelta;
      const tierDelta =
        RELEVANCE_TIER_RANK[b.relevance.tier] - RELEVANCE_TIER_RANK[a.relevance.tier];
      if (tierDelta !== 0) return tierDelta;
      if (b.importance.score !== a.importance.score) return b.importance.score - a.importance.score;
      if (b.confidence.score !== a.confidence.score) return b.confidence.score - a.confidence.score;
      return a.id.localeCompare(b.id);
    })
    .slice(0, MAX_ASK_FUSED_SITUATIONS);

  return { selected, queriedSymbols, queryClass };
}

// ---------------------------------------------------------------------------
// Deterministic translation — internal vocabulary never crosses this line
// ---------------------------------------------------------------------------

const WINDOW_LABEL: Record<string, string> = {
  "5D": "the last ~5 trading days",
  "20D": "the last ~month",
  "60D": "the last ~3 months",
  "120D": "the last ~6 months",
};

const MACRO_LABEL: Record<string, string> = {
  fed_funds_rate: "the Fed policy rate",
  cpi_yoy: "inflation (CPI, year over year)",
  core_cpi_yoy: "core inflation (CPI, year over year)",
  pce_yoy: "inflation (PCE, year over year)",
  core_pce_yoy: "core inflation (PCE, year over year)",
  unemployment_rate: "the unemployment rate",
  nonfarm_payrolls: "nonfarm payrolls",
  real_gdp: "real GDP",
  treasury_yield_2y: "the 2-year Treasury yield",
  treasury_yield_10y: "the 10-year Treasury yield",
  yield_curve_spread_10y_2y: "the Treasury yield curve (10-year minus 2-year)",
  gold_proxy: "gold (via an ETF proxy)",
  oil_proxy: "oil (via an ETF proxy)",
};

const MACRO_TREND_LABEL: Record<string, string> = {
  RISING: "rising vs. the prior reading",
  FALLING: "falling vs. the prior reading",
  ACCELERATING: "accelerating vs. the prior reading",
  DECELERATING: "decelerating vs. the prior reading",
  STABLE: "roughly stable",
};

const COMPANY_FACT_LABEL: Record<string, string> = {
  revenue_growth: "Revenue growth (reported)",
  gross_margin: "Gross margin (reported)",
  operating_margin: "Operating margin (reported)",
  profit_margin: "Profit margin (reported)",
  free_cash_flow: "Free cash flow (reported)",
  pe: "P/E ratio (reported)",
};

const EVENT_TONE_LABEL: Record<string, string> = {
  POSITIVE: "positive",
  NEGATIVE: "negative",
  MIXED: "mixed",
  UNKNOWN: "unclear",
};

const EVENT_MATERIALITY_LABEL: Record<string, string> = {
  HIGH: "high",
  MODERATE: "moderate",
  LOW: "low",
};

function formatNumber(raw: string): string {
  const value = Number(raw);
  return Number.isFinite(value) ? String(Math.round(value * 100) / 100) : raw;
}

/**
 * Translates one evidence item's structured summaryKey into a plain fact
 * line — values are COPIED (never recomputed) from what the deterministic
 * layer already produced. Returns `null` for internal-only evidence
 * (classification/graph-edge/evaluator-signal items — their content is
 * already carried by `scope`/other fields, and their vocabulary is not
 * user-facing).
 */
export function translateEvidence(item: FusedEvidence): string | null {
  const key = item.summaryKey;

  let match = /^market:momentum:([^=]+)=(.+)$/.exec(key);
  if (match) {
    const window = WINDOW_LABEL[match[1]] ?? match[1];
    return `Price change over ${window}: ${formatNumber(match[2])}%`;
  }

  match = /^sector:sector_relative_return:([^=]+)=(.+)$/.exec(key);
  if (match) {
    const window = WINDOW_LABEL[match[1]] ?? match[1];
    return `Performance vs. its sector over ${window}: ${formatNumber(match[2])} percentage points`;
  }

  match = /^sector:sector_vs_market_return:([^=]+)=(.+)$/.exec(key);
  if (match) {
    const window = WINDOW_LABEL[match[1]] ?? match[1];
    return `Sector performance vs. the broader market over ${window}: ${formatNumber(match[2])} percentage points`;
  }

  match = /^sector:sector_benchmark_return:([^=]+)=(.+)$/.exec(key);
  if (match) {
    const window = WINDOW_LABEL[match[1]] ?? match[1];
    return `Sector benchmark return over ${window}: ${formatNumber(match[2])}%`;
  }

  match = /^event:([a-z_]+):direction=([A-Z]+):materiality=([A-Z]+)$/.exec(key);
  if (match) {
    const typeLabel = match[1].replace(/_/g, " ");
    const tone = EVENT_TONE_LABEL[match[2]] ?? "unclear";
    const materiality = EVENT_MATERIALITY_LABEL[match[3]] ?? "unclear";
    const sampleSuffix = item.isSimulated ? " — illustrative sample data, not verified news" : "";
    return `A ${typeLabel}-related development (${tone} tone, ${materiality} significance)${sampleSuffix}`;
  }

  match = /^macro:([a-z_0-9]+)=([^:]+)(?::trend=([A-Z]+))?(?::regime=([A-Z]+))?$/.exec(key);
  if (match) {
    const label = MACRO_LABEL[match[1]] ?? match[1].replace(/_/g, " ");
    const trendSuffix = match[3]
      ? ` — ${MACRO_TREND_LABEL[match[3]] ?? match[3].toLowerCase()}`
      : "";
    const regimeSuffix = match[4] === "INVERTED" ? " — the yield curve is currently inverted" : "";
    const capitalized = label.charAt(0).toUpperCase() + label.slice(1);
    return `${capitalized}: ${formatNumber(match[2])}${trendSuffix}${regimeSuffix}`;
  }

  match = /^company:([a-z_]+)=(.+)$/.exec(key);
  if (match) {
    const label = COMPANY_FACT_LABEL[match[1]];
    return label ? `${label}: ${formatNumber(match[2])}` : null;
  }

  // sector:move_classification (covered by `scope`), relationship:*,
  // signal:* — internal, deliberately untranslated.
  return null;
}

function translateScope(situation: FusedSituation, subject: string): string | null {
  switch (situation.scope) {
    case "COMPANY_SPECIFIC":
      return `The move appears specific to ${subject} rather than driven by its sector or the broader market.`;
    case "SECTOR_LEVEL":
      return `${subject} moved together with its sector, while the sector diverged from the broader market.`;
    case "MARKET_LEVEL":
      return `The move happened in line with the broader market rather than being specific to ${subject}.`;
    case "MIXED":
      return `The pattern is mixed — the move partly diverged from both the sector and the broader market, so no single scope explains it.`;
    default:
      return null;
  }
}

const CONFLICT_LANGUAGE: Record<string, string> = {
  DIRECTION_MISMATCH: "The related event's tone and the price move point in different directions.",
  SCOPE_MISMATCH: "The evidence about whether this is company-driven or sector-driven is mixed.",
  TIME_MISMATCH: "The timing of the related event is not established as current.",
  EVIDENCE_GAP:
    "Wavjor can see the move, but does not yet have enough evidence to establish the reason.",
};

const UNCERTAINTY_LANGUAGE: Record<string, string> = {
  "event-move-causality-not-established":
    "A related event occurred around the same time, but the available evidence does not establish that it caused the move.",
  "movement-direction-unavailable":
    "The direction of the underlying move could not be confirmed from the available data.",
};

const RESEARCH_SUGGESTION: Record<FusedSituation["researchNeed"], string | null> = {
  RECOMMENDED:
    "Wavjor has not established the cause — a Research run (which you can start yourself) could investigate it.",
  OPTIONAL:
    "If you want, a Research run could examine the related evidence more deeply — it is never started automatically.",
  NONE: null,
};

function titleCaseSlug(slug: string): string {
  return slug
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function situationSubject(situation: FusedSituation): string {
  switch (situation.situationType) {
    case "COMPANY_EVENT":
    case "ASSET_MOVE":
      return situation.primaryEntity ?? situation.affectedAssets[0] ?? "an asset";
    case "SECTOR_MOVE": {
      const match = /^sector:(.+):movement:/.exec(situation.subjectKey);
      return match ? `the ${titleCaseSlug(match[1])} sector` : "a sector";
    }
    case "MARKET_MOVE":
      return "the broader market";
    case "MACRO_SHIFT": {
      const match = /^macro:([A-Z_0-9]+):/.exec(situation.subjectKey);
      return match
        ? (MACRO_LABEL[match[1].toLowerCase()] ?? match[1].toLowerCase())
        : "a macro indicator";
    }
    default:
      return "a situation";
  }
}

const KIND_BY_TYPE: Record<FusedSituation["situationType"], PersonalContextSituation["kind"]> = {
  COMPANY_EVENT: "asset-event",
  ASSET_MOVE: "asset-move",
  SECTOR_MOVE: "sector-move",
  MARKET_MOVE: "market-move",
  MACRO_SHIFT: "macro-shift",
  UNKNOWN: "asset-move",
};

const TONE_BY_DIRECTION: Record<FusedSituation["direction"], PersonalContextSituation["tone"]> = {
  POSITIVE: "positive",
  NEGATIVE: "negative",
  MIXED: "mixed",
  UNKNOWN: "unclear",
};

function buildPersonalNote(situation: FusedSituation): string | null {
  const { relevance } = situation;
  const symbols = situationSymbols(situation).sort().join(", ");
  if (relevance.tier === "HOLDING") {
    const weight =
      relevance.maxAffectedWeightPercent !== null
        ? ` — about ${Math.round(relevance.maxAffectedWeightPercent)}% of your portfolio`
        : "";
    return `You hold ${symbols}${weight}. This affects how relevant it is to you, not how significant the situation itself is.`;
  }
  if (relevance.tier === "WATCHLIST") {
    return `${symbols} is on your watchlist.`;
  }
  return null;
}

function situationDataState(situation: FusedSituation): PersonalContextSituation["dataState"] {
  if (situation.isSimulated) return "sample";
  if (situation.evidence.some((item) => item.isSimulated)) return "mixed";
  return "live";
}

/** Scoped to `event`-family evidence only — see `PersonalContextSituation.eventDataState`'s doc comment for why this must stay independent of the situation's overall `dataState`. */
function situationEventDataState(
  situation: FusedSituation,
): PersonalContextSituation["eventDataState"] {
  const eventEvidence = situation.evidence.filter((item) => item.family === "event");
  if (eventEvidence.length === 0) return "none";
  const hasLive = eventEvidence.some((item) => !item.isSimulated);
  const hasSimulated = eventEvidence.some((item) => item.isSimulated);
  if (hasSimulated && hasLive) return "mixed";
  if (hasSimulated) return "sample";
  return "live";
}

export function translateSituation(situation: FusedSituation): PersonalContextSituation {
  const subject = situationSubject(situation);

  const facts: string[] = [];
  for (const item of situation.evidence) {
    if (facts.length >= MAX_ASK_FACTS_PER_SITUATION) break;
    const line = translateEvidence(item);
    if (line && !facts.includes(line)) facts.push(line);
  }

  const cautions = new Set<string>();
  for (const conflict of situation.conflicts) {
    const line = CONFLICT_LANGUAGE[conflict.type];
    if (line) cautions.add(line);
  }
  for (const reason of situation.uncertaintyReasons) {
    const line = UNCERTAINTY_LANGUAGE[reason];
    if (line) cautions.add(line);
  }
  const dataState = situationDataState(situation);
  if (dataState !== "live") {
    cautions.add(
      "Part of this is based on illustrative sample data, not verified live information.",
    );
  }

  return {
    subject,
    relatedSymbols: situationSymbols(situation).sort(),
    kind: KIND_BY_TYPE[situation.situationType],
    facts,
    scope: translateScope(situation, subject),
    tone: TONE_BY_DIRECTION[situation.direction],
    importance: situation.importance.band,
    confidence: situation.confidence.score,
    personalNote: buildPersonalNote(situation),
    cautions: Array.from(cautions).slice(0, MAX_ASK_CAUTIONS_PER_SITUATION),
    researchSuggestion: RESEARCH_SUGGESTION[situation.researchNeed],
    dataState,
    eventDataState: situationEventDataState(situation),
  };
}

// ---------------------------------------------------------------------------
// Data limitations — context-relative honesty directives
// ---------------------------------------------------------------------------

/**
 * Each limitation is TRUE of the supplied context by construction (they
 * describe what the context does/doesn't contain, not the outside world) —
 * the structural defense against a model filling data gaps from general
 * knowledge or presenting sample events as verified news.
 *
 * Phase 5 audit fix — takes `FusionAvailabilityMeta`, computed by Fusion
 * from EVERY situation it built BEFORE its own `MAX_FUSED_SITUATIONS`
 * truncation, rather than scanning the (possibly already-truncated)
 * `fusedSituations` array Ask actually receives. Without this, a live event
 * situation ranked outside Fusion's own top-N could cause a false "no
 * verified news" claim even though live evidence genuinely existed this run
 * — see `FusionAvailabilityMeta`'s own doc comment.
 */
export function deriveDataLimitations(meta: FusionAvailabilityMeta): string[] {
  const limitations: string[] = [];

  if (meta.hasSimulatedEventEvidence && !meta.hasVerifiedLiveEventEvidence) {
    limitations.push(
      "Event data in this context is illustrative sample data — live verified news is not currently available. Never present these events as verified news or confirmed reporting.",
    );
  } else if (!meta.hasVerifiedLiveEventEvidence) {
    limitations.push(
      "This context contains no verified news or event data. Do not imply Wavjor has verified news explaining any market move.",
    );
  }

  if (!meta.hasMacroEvidence) {
    limitations.push(
      "This context contains no current macroeconomic figures (inflation, interest rates, employment, GDP). Never state current macro values as Wavjor data — say the data is not available instead.",
    );
  }

  return limitations.slice(0, MAX_ASK_DATA_LIMITATIONS);
}

// ---------------------------------------------------------------------------
// The one entry point
// ---------------------------------------------------------------------------

export type AskIntelligenceContext = {
  situations: PersonalContextSituation[];
  dataLimitations: string[];
  /** Phase 5 audit fix — exposed so `ai-chat/trust-guard.ts` can gate its own deterministic checks on the same pre-truncation availability facts, without re-deriving them from the (bounded, possibly-truncated) `situations` list. */
  meta: FusionAvailabilityMeta;
};

export function buildAskIntelligenceContext(input: {
  fusedSituations: FusedSituation[];
  meta: FusionAvailabilityMeta;
  question: string;
}): AskIntelligenceContext {
  const { selected } = selectAskSituations(input.fusedSituations, input.question);
  return {
    situations: selected.map(translateSituation),
    dataLimitations: deriveDataLimitations(input.meta),
    meta: input.meta,
  };
}
