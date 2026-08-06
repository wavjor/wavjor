import "server-only";
import { getQuotes } from "@/lib/market-data";
import type { SignalEntity } from "@/features/intelligence-engine/types";
import type {
  ConnectorQuery,
  ConnectorResult,
  RawEvidenceCandidate,
  SourceConnector,
  SourceDescriptor,
} from "@/features/research-engine/sources/types";

const SOURCE_ID = "internal:market-data";

const DESCRIPTOR: SourceDescriptor = {
  sourceId: SOURCE_ID,
  sourceClass: "market-data",
  authorityTier: 1,
  supportedEntityTypes: ["holding", "watchlist-asset"],
  // Matches `lib/market-data.ts`'s own 60s per-symbol quote cache TTL.
  freshnessSlaMinutes: 1,
  rateLimitPerMinute: 60,
  // Reuses this app's already-paid-for FMP integration — no incremental
  // research-specific spend, so this connector is free to select.
  costClass: "ZERO",
  licensing: { displayable: true, requiresAttribution: false, cacheable: true },
  canProduceEvidentiaryResults: true,
};

export type MarketDataEvidencePayload = {
  symbol: string;
  name: string;
  price: number;
  changePercent: number;
  currency: "USD" | "TRY";
};

function supports(entity: SignalEntity): boolean {
  return Boolean(entity.symbol) && (entity.type === "holding" || entity.type === "watchlist-asset");
}

/**
 * Thin wrapper over `lib/market-data.ts`'s real, existing `getQuotes()` —
 * no duplicated fetch/cache/fallback logic, that entire real-vs-simulated
 * decision already lives in that one function. This connector's only job
 * is to read the (Phase 2B-additive) `MarketQuote.isSimulated` flag and
 * translate it into this feature's own provenance vocabulary.
 *
 * Fail-closed: only an explicit `isSimulated === false` is ever labeled
 * `LIVE` — any other value (including a hypothetical future producer of
 * `MarketQuote` that omits the field) is treated as `FALLBACK`, never
 * silently promoted to evidentiary. `getQuotes()` itself never throws (see
 * its own doc comment); the one real failure mode this connector can
 * observe is the symbol resolving to no quote at all (neither real nor
 * simulated — e.g. a symbol not in this app's known-asset/known-crypto
 * catalog and not a recognized FX pair), which surfaces as a
 * `ConnectorFailure`, not a candidate.
 */
export const marketDataConnector: SourceConnector = {
  descriptor: DESCRIPTOR,
  supports,

  async fetch(query: ConnectorQuery): Promise<ConnectorResult> {
    const startedAt = Date.now();
    const symbol = query.entity.symbol;
    if (!symbol) {
      return {
        sourceId: SOURCE_ID,
        candidates: [],
        failure: { sourceId: SOURCE_ID, reason: "Entity has no symbol." },
        durationMs: Date.now() - startedAt,
      };
    }

    try {
      const quotes = await getQuotes([symbol]);
      const quote = quotes.get(symbol);
      if (!quote) {
        return {
          sourceId: SOURCE_ID,
          candidates: [],
          failure: { sourceId: SOURCE_ID, reason: `No quote available for ${symbol}.` },
          durationMs: Date.now() - startedAt,
        };
      }

      const candidate: RawEvidenceCandidate = {
        sourceId: SOURCE_ID,
        sourceClass: "market-data",
        provenanceStatus: quote.isSimulated === false ? "LIVE" : "FALLBACK",
        entity: query.entity,
        payload: {
          symbol: quote.symbol,
          name: quote.name,
          price: quote.price,
          changePercent: quote.changePercent,
          currency: quote.currency,
        } satisfies MarketDataEvidencePayload,
        fetchedAt: new Date().toISOString(),
      };

      return {
        sourceId: SOURCE_ID,
        candidates: [candidate],
        failure: null,
        durationMs: Date.now() - startedAt,
      };
    } catch (error) {
      return {
        sourceId: SOURCE_ID,
        candidates: [],
        failure: {
          sourceId: SOURCE_ID,
          reason: error instanceof Error ? error.message : "Market data lookup failed.",
        },
        durationMs: Date.now() - startedAt,
      };
    }
  },
};
