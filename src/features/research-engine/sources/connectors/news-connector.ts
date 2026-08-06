import "server-only";
import { getNewsForSymbol, type NewsItem } from "@/lib/news-data";
import type { SignalEntity } from "@/features/intelligence-engine/types";
import type {
  ConnectorQuery,
  ConnectorResult,
  RawEvidenceCandidate,
  SourceConnector,
  SourceDescriptor,
  SourceProvenanceStatus,
} from "@/features/research-engine/sources/types";

const SOURCE_ID = "internal:news";
const PLACEHOLDER_URL = "#";
const NEWS_LIMIT = 5;

const DESCRIPTOR: SourceDescriptor = {
  sourceId: SOURCE_ID,
  sourceClass: "high-quality-news",
  authorityTier: 2,
  supportedEntityTypes: ["holding", "watchlist-asset"],
  freshnessSlaMinutes: 5,
  rateLimitPerMinute: 30,
  costClass: "ZERO",
  licensing: { displayable: true, requiresAttribution: true, cacheable: true },
  canProduceEvidentiaryResults: true,
};

export type NewsEvidencePayload = {
  headline: string;
  source: string;
  url: string;
  /** The news layer's own pre-formatted relative-time string ("3 hr ago") — see `lib/news-data.ts`'s own doc comment. The Normalizer, not this connector, is responsible for converting it into an approximate ISO timestamp. */
  publishedAt: string;
};

function supports(entity: SignalEntity): boolean {
  return Boolean(entity.symbol) && (entity.type === "holding" || entity.type === "watchlist-asset");
}

/**
 * Fail-closed classification: only an item with an EXPLICIT `isMock ===
 * false` AND a real (non-placeholder) URL is ever labeled `LIVE`. Anything
 * else — `isMock: true`, `isMock` missing entirely (a malformed/older-shape
 * item), or a real-looking `isMock: false` item that still carries the `#`
 * placeholder URL — is labeled `MOCK`, never silently promoted. This is the
 * literal enforcement of "never treat an item with missing source
 * provenance as verified evidence."
 */
function provenanceForNewsItem(item: NewsItem): SourceProvenanceStatus {
  const hasPlaceholderUrl = !item.url || item.url.trim() === PLACEHOLDER_URL;
  if (hasPlaceholderUrl) return "MOCK";
  return item.isMock === false ? "LIVE" : "MOCK";
}

/**
 * Thin wrapper over `lib/news-data.ts`'s real, existing `getNewsForSymbol()`
 * — no duplicated fetch/cache/fallback logic. This connector's only job is
 * to read the (Phase 2B-additive) `NewsItem.isMock` flag plus the
 * pre-existing `url: "#"` placeholder convention and translate both into
 * this feature's own provenance vocabulary — a real illustrative-pool item
 * is caught even if `isMock` were ever wrong, since the placeholder-URL
 * check is independent and always wins.
 */
export const newsConnector: SourceConnector = {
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
      const items = await getNewsForSymbol(symbol, NEWS_LIMIT);
      const candidates: RawEvidenceCandidate[] = items.map((item) => ({
        sourceId: SOURCE_ID,
        sourceClass: "high-quality-news",
        provenanceStatus: provenanceForNewsItem(item),
        entity: query.entity,
        payload: {
          headline: item.headline,
          source: item.source,
          url: item.url,
          publishedAt: item.publishedAt,
        } satisfies NewsEvidencePayload,
        fetchedAt: new Date().toISOString(),
      }));

      return {
        sourceId: SOURCE_ID,
        candidates,
        failure:
          candidates.length === 0
            ? { sourceId: SOURCE_ID, reason: `No news found for ${symbol}.` }
            : null,
        durationMs: Date.now() - startedAt,
      };
    } catch (error) {
      return {
        sourceId: SOURCE_ID,
        candidates: [],
        failure: {
          sourceId: SOURCE_ID,
          reason: error instanceof Error ? error.message : "News lookup failed.",
        },
        durationMs: Date.now() - startedAt,
      };
    }
  },
};
