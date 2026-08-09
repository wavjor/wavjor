import type {
  ChangeClass,
  CheapWatchEntry,
  CheapWatchOutcome,
  CheapWatchSnapshot,
  SymbolChange,
} from "@/features/background-orchestration/types";

/**
 * Cheap Watch — the deterministic gate that answers "DID SOMETHING
 * MEANINGFUL CHANGE ENOUGH TO JUSTIFY HEAVIER WORK?" from already-fetched
 * low-cost data only. This module performs ZERO I/O and adds ZERO provider
 * fanout: entries are mapped from the existing `MarketQuote` contract by
 * the acquisition adapter, and the previous snapshot comes from the
 * repository.
 *
 * Classification rules per symbol vs the previous snapshot, in order:
 * 1. Simulated current data → DATA_UNAVAILABLE (mock can prove neither
 *    change nor calm — fail closed).
 * 2. Unparseable/too-old `observedAt` (> `CHEAP_WATCH_MAX_QUOTE_AGE_HOURS`)
 *    → DATA_UNAVAILABLE.
 * 3. No previous entry for the symbol → BASELINE (bootstrap — a first
 *    sighting is not a change).
 * 4. Non-computable delta (previous price ≤ 0) → DATA_UNAVAILABLE.
 * 5. |Δ%| ≥ `URGENT_MIN_ABS_DELTA_PERCENT` → URGENT_CHANGE;
 *    ≥ `MEANINGFUL_MIN_ABS_DELTA_PERCENT` → MEANINGFUL_CHANGE;
 *    > `NO_CHANGE_MAX_ABS_DELTA_PERCENT` → MINOR_CHANGE; else NO_CHANGE.
 *
 * The overall class is the highest-precedence symbol class
 * (URGENT > MEANINGFUL > DATA_UNAVAILABLE > BASELINE > MINOR > NO_CHANGE)
 * — unavailability outranks calm so a provider outage can never read as
 * "nothing happened", while still never triggering the heavy stack.
 */

export const NO_CHANGE_MAX_ABS_DELTA_PERCENT = 0.25;
export const MEANINGFUL_MIN_ABS_DELTA_PERCENT = 2;
export const URGENT_MIN_ABS_DELTA_PERCENT = 5;
/** A "current" quote older than this cannot honestly gate anything. */
export const CHEAP_WATCH_MAX_QUOTE_AGE_HOURS = 4;

const OVERALL_PRECEDENCE: ChangeClass[] = [
  "URGENT_CHANGE",
  "MEANINGFUL_CHANGE",
  "DATA_UNAVAILABLE",
  "BASELINE",
  "MINOR_CHANGE",
  "NO_CHANGE",
];

function quoteAgeHours(observedAt: string, evaluatedAt: string): number | null {
  const observed = Date.parse(observedAt);
  const evaluated = Date.parse(evaluatedAt);
  if (Number.isNaN(observed) || Number.isNaN(evaluated)) return null;
  return (evaluated - observed) / (1000 * 60 * 60);
}

function classifySymbol(
  current: CheapWatchEntry,
  previous: CheapWatchEntry | undefined,
  evaluatedAt: string,
): SymbolChange {
  if (current.isSimulated) {
    return {
      symbol: current.symbol,
      changeClass: "DATA_UNAVAILABLE",
      deltaPercent: null,
      reasons: ["cheap-watch:simulated-data-cannot-gate"],
    };
  }
  const age = quoteAgeHours(current.observedAt, evaluatedAt);
  if (age === null || age > CHEAP_WATCH_MAX_QUOTE_AGE_HOURS) {
    return {
      symbol: current.symbol,
      changeClass: "DATA_UNAVAILABLE",
      deltaPercent: null,
      reasons: [age === null ? "cheap-watch:unparseable-observed-at" : "cheap-watch:quote-too-old"],
    };
  }
  if (!previous) {
    return {
      symbol: current.symbol,
      changeClass: "BASELINE",
      deltaPercent: null,
      reasons: ["cheap-watch:baseline-established"],
    };
  }
  if (!(previous.price > 0)) {
    return {
      symbol: current.symbol,
      changeClass: "DATA_UNAVAILABLE",
      deltaPercent: null,
      reasons: ["cheap-watch:previous-price-unusable"],
    };
  }

  const deltaPercent = ((current.price - previous.price) / previous.price) * 100;
  const absDelta = Math.abs(deltaPercent);
  let changeClass: ChangeClass;
  if (absDelta >= URGENT_MIN_ABS_DELTA_PERCENT) changeClass = "URGENT_CHANGE";
  else if (absDelta >= MEANINGFUL_MIN_ABS_DELTA_PERCENT) changeClass = "MEANINGFUL_CHANGE";
  else if (absDelta > NO_CHANGE_MAX_ABS_DELTA_PERCENT) changeClass = "MINOR_CHANGE";
  else changeClass = "NO_CHANGE";

  return {
    symbol: current.symbol,
    changeClass,
    deltaPercent: Math.round(deltaPercent * 100) / 100,
    reasons: [`cheap-watch:delta-percent=${Math.round(deltaPercent * 100) / 100}`],
  };
}

export function detectCheapWatchChange(params: {
  scopeKey: string;
  previous: CheapWatchSnapshot | null;
  entries: CheapWatchEntry[];
  evaluatedAt: string;
}): CheapWatchOutcome {
  const { scopeKey, previous, evaluatedAt } = params;
  const entries = params.entries
    .slice()
    .sort((a, b) => a.symbol.localeCompare(b.symbol))
    .map((entry) => ({ ...entry, symbol: entry.symbol.toUpperCase() }));
  const previousBySymbol = new Map((previous?.entries ?? []).map((entry) => [entry.symbol, entry]));

  const symbolChanges = entries.map((entry) =>
    classifySymbol(entry, previousBySymbol.get(entry.symbol), evaluatedAt),
  );

  // A previously watched symbol MISSING from the current data is itself
  // unavailability — missing input must never read as "nothing happened".
  const currentSymbols = new Set(entries.map((entry) => entry.symbol));
  for (const prevEntry of previous?.entries ?? []) {
    if (!currentSymbols.has(prevEntry.symbol)) {
      symbolChanges.push({
        symbol: prevEntry.symbol,
        changeClass: "DATA_UNAVAILABLE",
        deltaPercent: null,
        reasons: ["cheap-watch:previously-watched-symbol-missing"],
      });
    }
  }
  symbolChanges.sort((a, b) => a.symbol.localeCompare(b.symbol));

  const isBaseline = previous === null;
  let overallClass: ChangeClass = isBaseline ? "BASELINE" : "NO_CHANGE";
  if (symbolChanges.length === 0) {
    overallClass = "DATA_UNAVAILABLE";
  } else {
    for (const candidate of OVERALL_PRECEDENCE) {
      if (symbolChanges.some((change) => change.changeClass === candidate)) {
        overallClass = candidate;
        break;
      }
    }
  }

  return {
    scopeKey,
    overallClass,
    symbolChanges,
    snapshot: { scopeKey, entries, capturedAt: evaluatedAt },
    isBaseline,
    reasons: [
      `cheap-watch:overall=${overallClass}`,
      ...(isBaseline ? ["cheap-watch:no-previous-snapshot"] : []),
    ],
  };
}

/** The single gate for heavy work — only genuinely meaningful movement justifies the heavy stack; baseline/minor/unavailable never do. */
export function isHeavyWorkWarranted(changeClass: ChangeClass): boolean {
  return changeClass === "MEANINGFUL_CHANGE" || changeClass === "URGENT_CHANGE";
}
