import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type {
  EvidenceItem,
  ResearchRequest,
  VerificationCheck,
  VerificationCheckResult,
  VerificationResult,
} from "@/features/research-engine/types";

/** Small clock-skew tolerance — a source's own clock or an approximate relative-time parse can be off by a little without genuinely being "future-dated." */
const FUTURE_DATE_TOLERANCE_MS = 60_000;
/** A fixed, documented placeholder threshold — Phase 2C's real recency/freshness scoring (part of a fuller Confidence/Ranking Engine) would refine this per question type; this is not that, just an honest, deterministic staleness cutoff. */
const MAX_EVIDENCE_AGE_DAYS = 30;
/** How many percentage points a claimed price move may differ from the real market-data quote before being flagged inconsistent. */
const MARKET_CONSISTENCY_TOLERANCE_POINTS = 3;

function parseTime(value: string | null): number | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
}

function checkDateValidity(item: EvidenceItem): VerificationCheckResult {
  if (!item.publishedAt) return "unverifiable";
  return parseTime(item.publishedAt) !== null ? "pass" : "fail";
}

function checkNotFutureDated(item: EvidenceItem, now: number): VerificationCheckResult {
  const time = parseTime(item.publishedAt);
  if (time === null) return "unverifiable";
  return time <= now + FUTURE_DATE_TOLERANCE_MS ? "pass" : "fail";
}

function checkEntityMatch(
  item: EvidenceItem,
  requestEntities: ResearchRequest["targetEntities"],
): VerificationCheckResult {
  if (item.entityRefs.length === 0) return "unverifiable";
  const requestSymbols = new Set(
    requestEntities
      .map((entity) => entity.symbol)
      .filter((symbol): symbol is string => Boolean(symbol)),
  );
  if (requestSymbols.size === 0) return "unverifiable";
  return item.entityRefs.some((ref) => ref.symbol && requestSymbols.has(ref.symbol))
    ? "pass"
    : "fail";
}

function checkSourceReferenceValid(item: EvidenceItem): VerificationCheckResult {
  if (!item.sourceUrl) return "unverifiable";
  const trimmed = item.sourceUrl.trim();
  if (trimmed === "" || trimmed === "#") return "fail";
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" || url.protocol === "http:" ? "pass" : "fail";
  } catch {
    return "fail";
  }
}

function checkRealProvenance(item: EvidenceItem): VerificationCheckResult {
  return isEvidentiaryProvenance(item.provenanceStatus) ? "pass" : "fail";
}

function extractPercentClaim(statement: string): number | null {
  const match = /(-?\d+(?:\.\d+)?)\s?%/.exec(statement);
  return match ? Number(match[1]) : null;
}

/**
 * Cross-checks a non-market-data item's stated price move (if it makes one)
 * against a real, evidentiary market-data item collected for the same
 * entity in the same research pass. `unverifiable` (not `fail`) whenever
 * there's nothing real to compare against — this check can only flag an
 * actual numeric contradiction, never confirm the underlying claim is true.
 */
function checkMarketConsistency(
  item: EvidenceItem,
  allItems: EvidenceItem[],
): VerificationCheckResult {
  if (item.sourceClass === "market-data") return "unverifiable";
  const claim = extractPercentClaim(item.statement);
  if (claim === null) return "unverifiable";

  const marketItem = allItems.find(
    (candidate) =>
      candidate.sourceClass === "market-data" &&
      isEvidentiaryProvenance(candidate.provenanceStatus) &&
      candidate.entityRefs.some((ref) =>
        item.entityRefs.some((itemRef) => itemRef.symbol && itemRef.symbol === ref.symbol),
      ),
  );
  if (!marketItem) return "unverifiable";

  const realChange = extractPercentClaim(marketItem.statement);
  if (realChange === null) return "unverifiable";

  return Math.abs(claim - realChange) <= MARKET_CONSISTENCY_TOLERANCE_POINTS ? "pass" : "fail";
}

function checkFreshness(item: EvidenceItem, now: number): VerificationCheckResult {
  const time = parseTime(item.publishedAt);
  if (time === null) return "unverifiable";
  const ageDays = (now - time) / 86_400_000;
  if (ageDays < 0) return "unverifiable"; // future-dated is `checkNotFutureDated`'s concern, not this one's
  return ageDays <= MAX_EVIDENCE_AGE_DAYS ? "pass" : "fail";
}

function sameEntitySet(a: EvidenceItem["entityRefs"], b: EvidenceItem["entityRefs"]): boolean {
  const symbolsA = new Set(a.map((entity) => entity.symbol).filter(Boolean));
  const symbolsB = new Set(b.map((entity) => entity.symbol).filter(Boolean));
  if (symbolsA.size !== symbolsB.size) return false;
  for (const symbol of symbolsA) if (!symbolsB.has(symbol)) return false;
  return true;
}

/** Flags an item as superseded only when a genuinely newer item from the SAME source, about the SAME entity, exists in the same collected set — a narrow, honest signal, not a general "this might be old news" guess. */
function checkNotSuperseded(item: EvidenceItem, allItems: EvidenceItem[]): VerificationCheckResult {
  const itemTime = parseTime(item.publishedAt);
  if (itemTime === null) return "unverifiable";

  const newerFromSameSource = allItems.some((other) => {
    if (other.evidenceId === item.evidenceId) return false;
    if (other.sourceId !== item.sourceId) return false;
    if (!sameEntitySet(other.entityRefs, item.entityRefs)) return false;
    const otherTime = parseTime(other.publishedAt);
    return otherTime !== null && otherTime > itemTime;
  });

  return newerFromSameSource ? "fail" : "pass";
}

function computeOverallStatus(
  checks: Partial<Record<VerificationCheck, VerificationCheckResult>>,
): VerificationResult["overallStatus"] {
  const values = Object.values(checks);
  if (values.includes("fail")) return "failed";
  if (values.includes("pass")) return "verified";
  return "unverified";
}

/**
 * Basic deterministic Verification (Phase 2B) — the checks this app's
 * actual infrastructure can perform today, no more:
 *
 * - `date-validity`/`not-future-dated`: is `publishedAt` a real, sensible
 *   timestamp.
 * - `entity-match`: does the item genuinely reference a symbol the
 *   `ResearchRequest` actually asked about.
 * - `source-reference-valid`: is `sourceUrl` a real, well-formed http(s)
 *   URL — rejects the `#` placeholder and anything unparseable.
 * - `real-provenance`: the Critical Data Integrity Rule, restated as a
 *   verification check — `LIVE`/`CACHED_LIVE` only.
 * - `market-consistency`: does a claimed price-move percentage roughly
 *   match this app's own real market data for the same entity, when both
 *   were collected.
 * - `freshness`: is the evidence within a fixed, documented staleness
 *   window.
 * - `not-superseded`: is there a genuinely newer item from the same source
 *   about the same entity.
 *
 * What this deliberately does NOT do: verify whether the underlying
 * real-world statement is true, detect a citation/circular-reporting graph
 * (no connector in this phase supplies that metadata — the Dedup Engine's
 * family grouping is what structurally prevents repeated reporting from
 * inflating support, a different mechanism than a per-item verification
 * check), or call an AI model for any part of this. Every check result is
 * `pass`/`fail`/`unverifiable` — `unverifiable` is the honest answer
 * whenever this app's real data genuinely can't establish something, never
 * silently treated as `pass`.
 */
export function verifyEvidence(
  items: EvidenceItem[],
  request: ResearchRequest,
  now: number = Date.now(),
): VerificationResult[] {
  return items.map((item) => {
    const checks: Partial<Record<VerificationCheck, VerificationCheckResult>> = {
      "date-validity": checkDateValidity(item),
      "not-future-dated": checkNotFutureDated(item, now),
      "entity-match": checkEntityMatch(item, request.targetEntities),
      "source-reference-valid": checkSourceReferenceValid(item),
      "real-provenance": checkRealProvenance(item),
      "market-consistency": checkMarketConsistency(item, items),
      freshness: checkFreshness(item, now),
      "not-superseded": checkNotSuperseded(item, items),
    };

    return {
      evidenceId: item.evidenceId,
      checks,
      overallStatus: computeOverallStatus(checks),
    };
  });
}
