import type {
  FinancialEventEntity,
  NormalizedNewsArticle,
} from "@/features/event-intelligence/types";

/**
 * Phase 5D — deterministic entity/asset resolution, using only knowledge
 * Wavjor already has (provider-supplied symbols, the user's known asset
 * universe). Strict priority order, no fuzzy matching, no LLM:
 *
 *   1. explicit provider symbols on the article (always trusted — the
 *      provider asserted the association);
 *   2. explicit ticker tokens in the headline ("$AAPL", "(AAPL)"), accepted
 *      ONLY when the token names a known asset — an unrecognized token is
 *      never resolved on formatting alone;
 *   3. an exact, unambiguous known company-name match in the headline
 *      (whole-word, case-insensitive, >= 4 chars).
 *
 * False negatives are preferred over false positives throughout: an article
 * that resolves to nothing is honestly unresolved, never guessed.
 */

/** The caller-supplied known-asset universe — portfolio holdings (symbol + real name) and watchlist symbols (name usually unknown, `null`). */
export type KnownAsset = {
  symbol: string;
  name: string | null;
};

export type EntityResolution = {
  primaryEntity: FinancialEventEntity | null;
  /** Uppercase, deduped, sorted. Empty when unresolved. */
  affectedAssets: string[];
};

/** "$AAPL" or "(AAPL)" — the only ticker-token shapes V1 recognizes, and only for symbols in the known universe. */
const DOLLAR_TICKER_PATTERN = /\$([A-Z]{1,6})\b/g;
const PAREN_TICKER_PATTERN = /\((?:NYSE|NASDAQ|AMEX)?:?\s*([A-Z]{1,6})\)/g;

const MIN_NAME_MATCH_LENGTH = 4;

/** Company-suffix noise stripped before name matching — "Apple Inc." should match a headline that says just "Apple", but ONLY via this fixed, inspectable suffix list, never a similarity metric. */
const NAME_SUFFIX_PATTERN =
  /[,.]?\s+(inc|corp|corporation|co|ltd|plc|sa|nv|ag|group|holdings?)\.?$/i;

function stripNameSuffix(name: string): string {
  return name.replace(NAME_SUFFIX_PATTERN, "").trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function nameMatchesTitle(name: string, title: string): number {
  const candidate = stripNameSuffix(name);
  if (candidate.length < MIN_NAME_MATCH_LENGTH) return -1;
  const pattern = new RegExp(
    `(?:^|[^a-z0-9])${escapeRegExp(candidate.toLowerCase())}(?:[^a-z0-9]|$)`,
  );
  const match = pattern.exec(title.toLowerCase());
  return match ? match.index : -1;
}

export function resolveArticleEntities(
  article: NormalizedNewsArticle,
  knownAssets: KnownAsset[],
): EntityResolution {
  const nameBySymbol = new Map<string, string | null>();
  for (const asset of knownAssets) {
    const symbol = asset.symbol.trim().toUpperCase();
    if (!symbol) continue;
    // A real name from any entry wins over a null from another.
    if (!nameBySymbol.has(symbol) || (nameBySymbol.get(symbol) === null && asset.name)) {
      nameBySymbol.set(symbol, asset.name);
    }
  }

  // Priority 1 — provider-supplied symbols, in provider order.
  if (article.symbols.length > 0) {
    const affected = Array.from(new Set(article.symbols)).sort();
    const primarySymbol = article.symbols[0];
    return {
      primaryEntity: { symbol: primarySymbol, name: nameBySymbol.get(primarySymbol) ?? null },
      affectedAssets: affected,
    };
  }

  // Priority 2 — explicit ticker tokens in the headline, known symbols only.
  const tokenSymbols: string[] = [];
  for (const pattern of [DOLLAR_TICKER_PATTERN, PAREN_TICKER_PATTERN]) {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(article.title)) !== null) {
      const symbol = match[1].toUpperCase();
      if (nameBySymbol.has(symbol) && !tokenSymbols.includes(symbol)) {
        tokenSymbols.push(symbol);
      }
    }
  }
  if (tokenSymbols.length > 0) {
    return {
      primaryEntity: {
        symbol: tokenSymbols[0],
        name: nameBySymbol.get(tokenSymbols[0]) ?? null,
      },
      affectedAssets: [...tokenSymbols].sort(),
    };
  }

  // Priority 3 — exact known company-name match, earliest position in the
  // headline is primary (symbol tie-break for determinism).
  const nameMatches: { symbol: string; name: string; position: number }[] = [];
  for (const [symbol, name] of nameBySymbol) {
    if (!name) continue;
    const position = nameMatchesTitle(name, article.title);
    if (position >= 0) nameMatches.push({ symbol, name, position });
  }
  if (nameMatches.length > 0) {
    nameMatches.sort((a, b) => a.position - b.position || a.symbol.localeCompare(b.symbol));
    return {
      primaryEntity: { symbol: nameMatches[0].symbol, name: nameMatches[0].name },
      affectedAssets: nameMatches.map((match) => match.symbol).sort(),
    };
  }

  return { primaryEntity: null, affectedAssets: [] };
}
