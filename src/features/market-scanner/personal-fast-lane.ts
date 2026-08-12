import "server-only";
import { getQuotes } from "@/lib/market-data";

/**
 * Market Intelligence V2 Phase 7 — the Personal Fast Lane. Deliberately
 * NEVER runs the Market Universe scan (`universe.ts`) or Selective
 * Enrichment (`enrichment.ts`) — it takes this user's ALREADY-KNOWN,
 * ALREADY-BOUNDED tracked symbol list (holdings + watchlist, typically a
 * handful of tickers) and re-prices ONLY those via one batched
 * `getQuotes()` call, at a MORE SENSITIVE movement threshold than the
 * Global Lane's `candidate-filter.ts` — a smaller move is worth surfacing
 * when it's a symbol this specific user actually holds/watches.
 *
 * This is what keeps the two lanes genuinely separate in cost: the Global
 * Lane is O(global distinct symbols) run once for everyone; this lane is
 * O(this user's own tracked symbols) — never O(users x symbols), and never
 * a second, heavier walk over the shared universe per user.
 */
export const PERSONAL_FAST_LANE_MOVE_THRESHOLD_PERCENT = 2;

export type PersonalFastLaneSignal = {
  symbol: string;
  price: number;
  changePercent: number;
  currency: "USD" | "TRY";
  isSimulated: boolean;
  qualifies: boolean;
  reasonCodes: string[];
  observedAt: string;
};

export async function runPersonalFastLane(
  trackedSymbols: string[],
  evaluatedAt: string,
): Promise<PersonalFastLaneSignal[]> {
  if (trackedSymbols.length === 0) return [];

  const quotes = await getQuotes(trackedSymbols);

  const signals: PersonalFastLaneSignal[] = [];
  for (const symbol of trackedSymbols) {
    const quote = quotes.get(symbol);
    if (!quote) continue; // fail closed — an unresolvable symbol is dropped, never fabricated.

    const reasonCodes: string[] = [];
    if (quote.isSimulated) {
      reasonCodes.push("personal-fast-lane:simulated-pulse-excluded");
    } else if (Math.abs(quote.changePercent) < PERSONAL_FAST_LANE_MOVE_THRESHOLD_PERCENT) {
      reasonCodes.push("personal-fast-lane:movement-below-threshold");
    } else {
      reasonCodes.push(`personal-fast-lane:movement=${quote.changePercent.toFixed(1)}%`);
    }

    signals.push({
      symbol,
      price: quote.price,
      changePercent: quote.changePercent,
      currency: quote.currency,
      isSimulated: quote.isSimulated,
      qualifies:
        !quote.isSimulated &&
        Math.abs(quote.changePercent) >= PERSONAL_FAST_LANE_MOVE_THRESHOLD_PERCENT,
      reasonCodes,
      observedAt: evaluatedAt,
    });
  }
  return signals;
}
