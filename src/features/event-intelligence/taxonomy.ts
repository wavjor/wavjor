import type {
  FinancialEventConfidence,
  FinancialEventDirection,
  FinancialEventType,
} from "@/features/event-intelligence/types";

/**
 * Phase 5D — deterministic event classification. Transparent, ordered rule
 * tables over a normalized (lowercased) headline; no NLP model, no LLM, no
 * scoring black box. Every decision is reconstructible from the exported
 * tables plus the matched rule ids the classification carries.
 *
 * Conservatism rules:
 * - A type qualifies only via at least one STRONG pattern, or at least two
 *   DISTINCT weak cues — a single ambiguous word never classifies.
 * - When several types qualify, strong beats weak; remaining ties resolve
 *   by fixed table order (most-specific families listed first) — never a
 *   runtime heuristic.
 * - Direction is set only when explicit wording supports it (its own rule
 *   table, scoped to the chosen type); both a POSITIVE and a NEGATIVE match
 *   for the same type is honestly `MIXED`; no match is `UNKNOWN`.
 * - No rule ever infers a price reaction or investment advice.
 */

export type ClassificationRule = {
  id: string;
  eventType: FinancialEventType;
  /** "strong" = distinctive event phrasing that alone qualifies the type; "weak" = a supporting cue that only counts in combination with another distinct weak cue of the same type. */
  strength: "strong" | "weak";
  pattern: RegExp;
};

export type DirectionRule = {
  id: string;
  eventType: FinancialEventType;
  direction: "POSITIVE" | "NEGATIVE";
  pattern: RegExp;
};

/**
 * Ordered most-specific-first — this order IS the deterministic tie-break
 * between equally-strong qualifying types (e.g. an earnings headline that
 * also raises guidance classifies as GUIDANCE, the more specific situation).
 */
export const CLASSIFICATION_RULES: ClassificationRule[] = [
  // SPLIT
  {
    id: "split:stock-split",
    eventType: "SPLIT",
    strength: "strong",
    pattern: /\b(stock split|reverse split|\d+[- ]for[- ]\d+ (stock )?split)\b/,
  },
  // DIVIDEND
  {
    id: "dividend:action",
    eventType: "DIVIDEND",
    strength: "strong",
    pattern:
      /\b(declares?|raises?|increases?|hikes?|boosts?|cuts?|reduces?|slashes?|suspends?|initiates?)\b.*\bdividends?\b/,
  },
  {
    id: "dividend:action-after",
    eventType: "DIVIDEND",
    strength: "strong",
    pattern: /\bdividends?\b.*\b(increase[sd]?|hikes?|cuts?|raised|reduced|suspended|suspension)\b/,
  },
  { id: "dividend:mention", eventType: "DIVIDEND", strength: "weak", pattern: /\bdividends?\b/ },
  // BUYBACK
  {
    id: "buyback:program",
    eventType: "BUYBACK",
    strength: "strong",
    pattern: /\b(buybacks?|share repurchases?|repurchase (program|authorization|plan))\b/,
  },
  // GUIDANCE
  {
    id: "guidance:action",
    eventType: "GUIDANCE",
    strength: "strong",
    pattern:
      /\b(raises?|raised|boosts?|lifts?|hikes?|cuts?|lowers?|slashes?|trims?|withdraws?|reaffirms?|maintains?|issues?|updates?)\b.*\b(guidance|outlook|forecast)\b/,
  },
  {
    id: "guidance:action-after",
    eventType: "GUIDANCE",
    strength: "strong",
    pattern: /\b(guidance|outlook|forecast)\b.*\b(raised|cut|lowered|withdrawn|reaffirmed)\b/,
  },
  {
    id: "guidance:mention",
    eventType: "GUIDANCE",
    strength: "weak",
    pattern: /\b(guidance|outlook)\b/,
  },
  // EARNINGS
  {
    id: "earnings:quarterly-results",
    eventType: "EARNINGS",
    strength: "strong",
    pattern:
      /\b(quarterly|q[1-4]|first[- ]quarter|second[- ]quarter|third[- ]quarter|fourth[- ]quarter)\b.*\b(results?|earnings|revenue|profit|loss|deliveries)\b/,
  },
  {
    id: "earnings:report-verb",
    eventType: "EARNINGS",
    strength: "strong",
    pattern: /\breports?\b.*\b(revenue|earnings|profit|loss|eps)\b/,
  },
  {
    id: "earnings:beat-miss",
    eventType: "EARNINGS",
    strength: "strong",
    pattern:
      /\b(earnings|revenue|profit|eps|estimates?)\b.*\b(beats?|tops?|misses?|miss)\b|\b(beats?|tops?|misses?)\b.*\b(estimates?|expectations|forecasts?|street)\b/,
  },
  { id: "earnings:mention", eventType: "EARNINGS", strength: "weak", pattern: /\bearnings\b/ },
  { id: "earnings:eps", eventType: "EARNINGS", strength: "weak", pattern: /\beps\b/ },
  { id: "earnings:revenue", eventType: "EARNINGS", strength: "weak", pattern: /\brevenue\b/ },
  // M_AND_A
  {
    id: "m-and-a:core",
    eventType: "M_AND_A",
    strength: "strong",
    pattern:
      /\b(acquires?|acquisition|mergers?|merges? with|to acquire|takeovers?|buyouts?|agrees? to buy)\b/,
  },
  // MANAGEMENT (executive role + a change verb, either order)
  {
    id: "management:role-change",
    eventType: "MANAGEMENT",
    strength: "strong",
    pattern:
      /\b(ceo|cfo|coo|cto|chief executive|chief financial|chairman|chairwoman)\b.*\b(resigns?|resignation|steps? down|stepping down|departs?|departure|retires?|retirement|appointed|ousted|fired)\b/,
  },
  {
    id: "management:change-role",
    eventType: "MANAGEMENT",
    strength: "strong",
    pattern:
      /\b(appoints?|names?|named|hires?|promotes?)\b.*\b(as )?(new )?(ceo|cfo|coo|cto|chief executive|chief financial|chairman|chairwoman)\b/,
  },
  // ANALYST
  {
    id: "analyst:rating-change",
    eventType: "ANALYST",
    strength: "strong",
    pattern:
      /\b(upgrades?|upgraded|downgrades?|downgraded)\b.*\bto (buy|sell|hold|neutral|overweight|underweight|outperform|underperform|market perform)\b/,
  },
  {
    id: "analyst:price-target",
    eventType: "ANALYST",
    strength: "strong",
    pattern: /\bprice target\b/,
  },
  {
    id: "analyst:coverage",
    eventType: "ANALYST",
    strength: "strong",
    pattern: /\binitiates? coverage\b/,
  },
  {
    id: "analyst:upgrade-word",
    eventType: "ANALYST",
    strength: "weak",
    pattern: /\bupgrade(s|d)?\b/,
  },
  {
    id: "analyst:downgrade-word",
    eventType: "ANALYST",
    strength: "weak",
    pattern: /\bdowngrade(s|d)?\b/,
  },
  { id: "analyst:analyst-word", eventType: "ANALYST", strength: "weak", pattern: /\banalysts?\b/ },
  // REGULATION
  {
    id: "regulation:approval",
    eventType: "REGULATION",
    strength: "strong",
    pattern:
      /\b(fda|sec|ftc|doj|eu|regulators?|regulatory|antitrust)\b.*\b(approves?|approval|clears?|clearance|rejects?|rejection|fines?|charges?|probes?|investigations?|enforcement|lawsuit)\b/,
  },
  {
    id: "regulation:approval-generic",
    eventType: "REGULATION",
    strength: "strong",
    pattern: /\b(wins?|receives?|granted|secures?)\b.*\b(regulatory|fda) (approval|clearance)\b/,
  },
  {
    id: "regulation:antitrust",
    eventType: "REGULATION",
    strength: "strong",
    pattern: /\bantitrust\b/,
  },
  {
    id: "regulation:mention",
    eventType: "REGULATION",
    strength: "weak",
    pattern: /\bregulators?|regulatory\b/,
  },
  // LAWSUIT
  {
    id: "lawsuit:core",
    eventType: "LAWSUIT",
    strength: "strong",
    pattern: /\b(lawsuits?|litigation|class action|court (ruling|rules)|settles?|settlement)\b/,
  },
  {
    id: "lawsuit:sue",
    eventType: "LAWSUIT",
    strength: "strong",
    pattern: /\b(sues?|sued|suing)\b/,
  },
  // INSIDER
  {
    id: "insider:trading",
    eventType: "INSIDER",
    strength: "strong",
    pattern: /\binsider (buying|selling|purchases?|sales?)\b/,
  },
  {
    id: "insider:exec-shares",
    eventType: "INSIDER",
    strength: "strong",
    pattern:
      /\b(ceo|cfo|executives?|directors?)\b.*\b(buys?|sells?|bought|sold|purchases?)\b.*\bshares\b/,
  },
  // SUPPLY_CHAIN
  {
    id: "supply-chain:core",
    eventType: "SUPPLY_CHAIN",
    strength: "strong",
    pattern:
      /\b(supply chain|supply constraints?|(chip|parts?|component) shortages?|production (halts?|halted|cuts?|delays?)|recalls?)\b/,
  },
  // PRODUCT
  {
    id: "product:unveil",
    eventType: "PRODUCT",
    strength: "strong",
    pattern: /\b(unveils?|unveiled|product launch|new product)\b/,
  },
  {
    id: "product:launch-word",
    eventType: "PRODUCT",
    strength: "weak",
    pattern: /\blaunch(es|ed)?\b/,
  },
  {
    id: "product:introduce-word",
    eventType: "PRODUCT",
    strength: "weak",
    pattern: /\bintroduces?\b/,
  },
  // MACRO
  {
    id: "macro:fed-rates",
    eventType: "MACRO",
    strength: "strong",
    pattern: /\b(federal reserve|fed|ecb|central bank)\b.*\b(rates?|policy)\b/,
  },
  {
    id: "macro:indicators",
    eventType: "MACRO",
    strength: "strong",
    pattern: /\b(cpi|inflation|gdp|jobs report|nonfarm payrolls|unemployment rate)\b/,
  },
  { id: "macro:rates-word", eventType: "MACRO", strength: "weak", pattern: /\binterest rates?\b/ },
  // GEOPOLITICAL
  {
    id: "geopolitical:core",
    eventType: "GEOPOLITICAL",
    strength: "strong",
    pattern: /\b(tariffs?|sanctions?|trade war|export (controls?|bans?|restrictions?))\b/,
  },
  // SECTOR
  {
    id: "sector:wide",
    eventType: "SECTOR",
    strength: "strong",
    pattern: /\b(sector|industry)[- ]wide\b/,
  },
  { id: "sector:sector-word", eventType: "SECTOR", strength: "weak", pattern: /\bsector\b/ },
  { id: "sector:industry-word", eventType: "SECTOR", strength: "weak", pattern: /\bindustry\b/ },
];

/**
 * Direction only where the spec's conservative examples clearly support it.
 * Deliberately absent: M_AND_A, MANAGEMENT, SPLIT, INSIDER, MACRO,
 * GEOPOLITICAL, SECTOR, PRODUCT — headline wording alone can't honestly
 * establish directional company impact for those, so they stay `UNKNOWN`.
 */
export const DIRECTION_RULES: DirectionRule[] = [
  {
    id: "dir:guidance-raise",
    eventType: "GUIDANCE",
    direction: "POSITIVE",
    pattern: /\b(raises?|raised|boosts?|lifts?|hikes?)\b/,
  },
  {
    id: "dir:guidance-cut",
    eventType: "GUIDANCE",
    direction: "NEGATIVE",
    pattern: /\b(cuts?|lowers?|lowered|slashes?|trims?|withdraws?|withdrawn)\b/,
  },
  {
    id: "dir:earnings-beat",
    eventType: "EARNINGS",
    direction: "POSITIVE",
    pattern: /\b(beats?|tops?|exceeds?)\b|\brecord (quarterly )?(revenue|profit|earnings|margin)\b/,
  },
  {
    id: "dir:earnings-miss",
    eventType: "EARNINGS",
    direction: "NEGATIVE",
    pattern: /\b(misses?|falls? short|below (estimates?|expectations|forecasts?))\b/,
  },
  {
    id: "dir:dividend-raise",
    eventType: "DIVIDEND",
    direction: "POSITIVE",
    pattern: /\b(raises?|increases?|hikes?|boosts?|initiates?)\b/,
  },
  {
    id: "dir:dividend-cut",
    eventType: "DIVIDEND",
    direction: "NEGATIVE",
    pattern: /\b(cuts?|reduces?|slashes?|suspends?|suspension)\b/,
  },
  {
    id: "dir:buyback-announce",
    eventType: "BUYBACK",
    direction: "POSITIVE",
    pattern: /\b(announces?|authorizes?|approves?|expands?|new)\b/,
  },
  {
    id: "dir:analyst-upgrade",
    eventType: "ANALYST",
    direction: "POSITIVE",
    pattern: /\bupgrade(s|d)?\b|\b(raises?|lifts?|boosts?)\b.*\bprice target\b/,
  },
  {
    id: "dir:analyst-downgrade",
    eventType: "ANALYST",
    direction: "NEGATIVE",
    pattern: /\bdowngrade(s|d)?\b|\b(cuts?|lowers?|slashes?)\b.*\bprice target\b/,
  },
  {
    id: "dir:regulation-approval",
    eventType: "REGULATION",
    direction: "POSITIVE",
    pattern: /\b(approves?|approval|clears?|clearance)\b/,
  },
  {
    id: "dir:regulation-rejection",
    eventType: "REGULATION",
    direction: "NEGATIVE",
    pattern: /\b(rejects?|rejection|fines?|fined)\b/,
  },
  {
    id: "dir:lawsuit-loss",
    eventType: "LAWSUIT",
    direction: "NEGATIVE",
    pattern: /\b(loses (lawsuit|case)|court rules against|found liable|ordered to pay)\b/,
  },
  {
    id: "dir:supply-negative",
    eventType: "SUPPLY_CHAIN",
    direction: "NEGATIVE",
    pattern: /\b(recalls?|production halts?|halted)\b/,
  },
];

export type EventClassification = {
  eventType: FinancialEventType;
  direction: FinancialEventDirection;
  confidence: FinancialEventConfidence;
  /** Every classification + direction rule id that participated — the full audit trail. Empty for UNCLASSIFIED. */
  matchedRuleIds: string[];
};

/** Same normalization the Research Engine's normalizer applies before fingerprinting — lowercase, strip non-alphanumerics, collapse whitespace — so rule patterns match one predictable text form. */
export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s$-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const UNCLASSIFIED: EventClassification = {
  eventType: "UNCLASSIFIED",
  direction: "UNKNOWN",
  confidence: "LOW",
  matchedRuleIds: [],
};

/**
 * News Content Intelligence V1 — `summary` (FMP's real lede/summary text,
 * when the article carried one) is appended to the title before rule
 * matching, so a real material fact only stated in the summary (never in
 * the headline itself) can still qualify/strengthen a classification —
 * never analyzing from headline sentiment alone when richer content is
 * actually available, per the same rule engine, no new NLP. Omitting
 * `summary` (or passing `null`) preserves the exact prior headline-only
 * behavior — every existing caller/test is unaffected.
 */
export function classifyHeadline(title: string, summary?: string | null): EventClassification {
  const text = normalizeTitle(summary ? `${title} ${summary}` : title);
  if (!text) return UNCLASSIFIED;

  const matchesByType = new Map<FinancialEventType, ClassificationRule[]>();
  const typeOrder: FinancialEventType[] = [];
  for (const rule of CLASSIFICATION_RULES) {
    if (!typeOrder.includes(rule.eventType)) typeOrder.push(rule.eventType);
    if (rule.pattern.test(text)) {
      const existing = matchesByType.get(rule.eventType) ?? [];
      existing.push(rule);
      matchesByType.set(rule.eventType, existing);
    }
  }

  // Qualification: >=1 strong match, or >=2 distinct weak cues of the same
  // type. The FIRST strong-qualifying type in table order wins; only if no
  // type qualifies via a strong match does the first weak-qualifying type
  // win instead — never a runtime heuristic.
  let chosenType: FinancialEventType | null = null;
  let chosenViaStrong = false;
  let chosenRules: ClassificationRule[] = [];
  for (const type of typeOrder) {
    const rules = matchesByType.get(type);
    if (!rules) continue;
    const hasStrong = rules.some((candidate) => candidate.strength === "strong");
    const qualifies =
      hasStrong || rules.filter((candidate) => candidate.strength === "weak").length >= 2;
    if (!qualifies) continue;
    if (chosenType === null || (hasStrong && !chosenViaStrong)) {
      chosenType = type;
      chosenViaStrong = hasStrong;
      chosenRules = rules;
    }
    if (chosenViaStrong) break;
  }

  if (chosenType === null) return UNCLASSIFIED;

  const directionMatches = DIRECTION_RULES.filter(
    (rule) => rule.eventType === chosenType && rule.pattern.test(text),
  );
  const hasPositive = directionMatches.some((rule) => rule.direction === "POSITIVE");
  const hasNegative = directionMatches.some((rule) => rule.direction === "NEGATIVE");
  const direction: FinancialEventDirection =
    hasPositive && hasNegative
      ? "MIXED"
      : hasPositive
        ? "POSITIVE"
        : hasNegative
          ? "NEGATIVE"
          : "UNKNOWN";

  const confidence: FinancialEventConfidence = !chosenViaStrong
    ? "LOW"
    : direction === "UNKNOWN"
      ? "MODERATE"
      : "HIGH";

  return {
    eventType: chosenType,
    direction,
    confidence,
    matchedRuleIds: [
      ...chosenRules.map((rule) => rule.id),
      ...directionMatches.map((rule) => rule.id),
    ],
  };
}
