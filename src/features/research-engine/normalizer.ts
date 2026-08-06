import { hashString } from "@/features/research-engine/hash";
import type { EvidenceItem, ResearchPlan } from "@/features/research-engine/types";
import type { RawEvidenceCandidate } from "@/features/research-engine/sources/types";
import type { MarketDataEvidencePayload } from "@/features/research-engine/sources/connectors/market-data-connector";
import type { NewsEvidencePayload } from "@/features/research-engine/sources/connectors/news-connector";

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function contentFingerprint(statement: string): string {
  return hashString(normalizeText(statement));
}

/**
 * Approximate ISO timestamp from the news layer's pre-formatted
 * relative-time string ("3 hr ago", "Just now") — the only form
 * `NewsItem.publishedAt` is available in today (see `lib/news-data.ts`'s
 * own doc comment: it never exposes a raw ISO timestamp). Mirrors
 * `personal-intelligence/service.ts`'s private `estimateMinutesAgo` parsing
 * logic in spirit (not imported directly — that function is private to a
 * different feature) — a small, self-contained equivalent. Returns `null`
 * for an unparseable string, never a guessed date.
 */
function estimateIsoFromRelativeTime(relative: string, now: Date): string | null {
  if (relative === "Just now") return now.toISOString();
  const match = /^(\d+)\s+(min|hr|day)s?\s+ago$/.exec(relative.trim());
  if (!match) return null;
  const value = Number(match[1]);
  const unitMs = match[2] === "min" ? 60_000 : match[2] === "hr" ? 3_600_000 : 86_400_000;
  return new Date(now.getTime() - value * unitMs).toISOString();
}

function normalizeMarketDataCandidate(
  candidate: RawEvidenceCandidate,
  plan: ResearchPlan,
): EvidenceItem {
  const payload = candidate.payload as MarketDataEvidencePayload;
  const statement = `${payload.symbol} is trading at ${payload.price.toFixed(2)} ${payload.currency}, ${
    payload.changePercent >= 0 ? "up" : "down"
  } ${Math.abs(payload.changePercent).toFixed(2)}% today.`;
  const fingerprint = contentFingerprint(statement);

  return {
    evidenceId: `re:${plan.planId}:${candidate.sourceId}:${fingerprint}`,
    sourceId: candidate.sourceId,
    sourceClass: candidate.sourceClass,
    sourceUrl: null,
    title: `${payload.symbol} quote`,
    statement,
    publishedAt: candidate.fetchedAt,
    retrievedAt: candidate.fetchedAt,
    entityRefs: [candidate.entity],
    // A single quote isn't "sector-breadth" (broad-market data) in any
    // meaningful sense, and it isn't news/macro/an-earnings-event either —
    // it's real, useful supporting/cross-check evidence (see
    // `verification.ts`'s market-consistency check) without cleanly fitting
    // any of the Brain's four `MissingEvidenceType` gaps. "other" is the
    // honest label, not a forced fit into "sector-breadth".
    evidenceType: "other",
    directness: "direct",
    sourceTier: "primary",
    provenanceStatus: candidate.provenanceStatus,
    sourceAuthorityTier: 1,
    contentFingerprint: fingerprint,
  };
}

function normalizeNewsCandidate(
  candidate: RawEvidenceCandidate,
  plan: ResearchPlan,
  now: Date,
): EvidenceItem {
  const payload = candidate.payload as NewsEvidencePayload;
  const isPlaceholderUrl = !payload.url || payload.url.trim() === "#";
  const fingerprint = contentFingerprint(payload.headline);

  return {
    evidenceId: `re:${plan.planId}:${candidate.sourceId}:${fingerprint}`,
    sourceId: candidate.sourceId,
    sourceClass: candidate.sourceClass,
    // Never carries the `#` placeholder through as if it were a real
    // reference — belt-and-suspenders beyond the connector's own
    // provenance classification, so a normalized item can never present a
    // fake URL as real even if something upstream misclassified it.
    sourceUrl: isPlaceholderUrl ? null : payload.url,
    title: payload.headline,
    statement: payload.headline,
    publishedAt: estimateIsoFromRelativeTime(payload.publishedAt, now),
    retrievedAt: candidate.fetchedAt,
    entityRefs: [candidate.entity],
    evidenceType: "news",
    directness: "direct",
    sourceTier: "secondary",
    provenanceStatus: candidate.provenanceStatus,
    sourceAuthorityTier: 2,
    contentFingerprint: fingerprint,
  };
}

/**
 * Normalizes provider-specific `RawEvidenceCandidate`s into the one
 * `EvidenceItem` contract every downstream module (Dedup, Verification,
 * Result Builder) consumes. Never fabricates a missing field — a value
 * that isn't genuinely available (e.g. `NewsEvidencePayload.publishedAt`
 * failing to parse) becomes `null`, never a guess. `provenanceStatus` is
 * always copied straight from the candidate, never re-derived or upgraded
 * here — normalization reshapes data, it never launders a fallback into
 * evidence.
 *
 * An unrecognized `sourceClass` (no future connector has a mapping branch
 * here yet) degrades to an honest, structurally `UNAVAILABLE` item rather
 * than throwing or guessing a shape — the pipeline stays valid even for a
 * connector class this function doesn't know how to read yet.
 */
export function normalizeCandidates(
  candidates: RawEvidenceCandidate[],
  plan: ResearchPlan,
): EvidenceItem[] {
  const now = new Date();

  return candidates.map((candidate) => {
    if (candidate.sourceClass === "market-data") {
      return normalizeMarketDataCandidate(candidate, plan);
    }
    if (candidate.sourceClass === "high-quality-news") {
      return normalizeNewsCandidate(candidate, plan, now);
    }

    const fallbackStatement = "";
    return {
      evidenceId: `re:${plan.planId}:${candidate.sourceId}:unrecognized:${hashString(`${candidate.sourceId}:${candidate.fetchedAt}`)}`,
      sourceId: candidate.sourceId,
      sourceClass: candidate.sourceClass,
      sourceUrl: null,
      title: "Unrecognized source payload",
      statement: fallbackStatement,
      publishedAt: null,
      retrievedAt: candidate.fetchedAt,
      entityRefs: [candidate.entity],
      evidenceType: "other",
      directness: "indirect",
      sourceTier: "secondary",
      provenanceStatus: "UNAVAILABLE",
      sourceAuthorityTier: 3,
      contentFingerprint: contentFingerprint(fallbackStatement || candidate.sourceId),
    };
  });
}
