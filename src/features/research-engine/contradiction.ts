import { hashString } from "@/features/research-engine/hash";
import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type {
  Contradiction,
  ContradictionKind,
  EvidenceFamily,
  EvidenceItem,
} from "@/features/research-engine/types";

/** Below this magnitude, a percent-claim difference is noise, not a real disagreement. */
const MIN_DIRECT_MAGNITUDE = 0.5;
/** Same-sign claims farther apart than this (percentage points) likely describe different scopes/windows, not the same fact stated twice. */
const SCOPE_MISMATCH_THRESHOLD = 10;
/** Same-sign claims this close are treated as "the same claim" for timing-mismatch purposes. */
const TIMING_MATCH_TOLERANCE = 1;
/** Two "same claim" reports this far apart in time are flagged, not silently treated as one fresh confirmation. */
const TIMING_MISMATCH_HOURS = 24;

const POSITIVE_KEYWORDS = [
  "beat",
  "beats",
  "up",
  "rose",
  "rise",
  "surged",
  "surge",
  "gained",
  "gain",
  "strong",
  "record",
  "rally",
];
const NEGATIVE_KEYWORDS = [
  "missed",
  "misses",
  "down",
  "fell",
  "fall",
  "dropped",
  "drop",
  "weak",
  "decline",
  "declined",
  "slump",
  "plunge",
  "plunged",
];
const INTERPRETIVE_KEYWORDS = [
  "could",
  "may",
  "might",
  "likely",
  "expected",
  "expect",
  "analysts",
  "believe",
  "estimate",
  "estimated",
  "forecast",
  "anticipate",
];

function containsAny(text: string, keywords: string[]): boolean {
  const lower = text.toLowerCase();
  return keywords.some((keyword) => lower.includes(keyword));
}

type QualitativeDirection = "positive" | "negative" | "neutral";

function qualitativeDirection(statement: string): QualitativeDirection {
  const positive = containsAny(statement, POSITIVE_KEYWORDS);
  const negative = containsAny(statement, NEGATIVE_KEYWORDS);
  if (positive && !negative) return "positive";
  if (negative && !positive) return "negative";
  return "neutral";
}

function isInterpretive(item: EvidenceItem, claim: number | null): boolean {
  return claim === null && containsAny(item.statement, INTERPRETIVE_KEYWORDS);
}

function isFactual(item: EvidenceItem, claim: number | null): boolean {
  return claim !== null || item.sourceClass === "market-data";
}

/**
 * Real statements almost never write a literal "-5%" — they write "down
 * 5%" or "fell 5%". An explicit minus sign in the text is always
 * authoritative when present; otherwise the sign is inferred from the same
 * directional keyword lists `qualitativeDirection()` uses (reused, not
 * duplicated), defaulting to positive only when neither a down-word nor an
 * explicit sign is present.
 */
function extractPercentClaim(statement: string): number | null {
  const match = /(-?\d+(?:\.\d+)?)\s?%/.exec(statement);
  if (!match) return null;
  const magnitude = Number(match[1]);
  if (match[1].startsWith("-")) return magnitude;
  return containsAny(statement, NEGATIVE_KEYWORDS) && !containsAny(statement, POSITIVE_KEYWORDS)
    ? -Math.abs(magnitude)
    : magnitude;
}

function sameEntity(a: EvidenceItem, b: EvidenceItem): boolean {
  const symbolsA = new Set(a.entityRefs.map((entity) => entity.symbol).filter(Boolean));
  const symbolsB = new Set(b.entityRefs.map((entity) => entity.symbol).filter(Boolean));
  for (const symbol of symbolsA) if (symbolsB.has(symbol)) return true;
  return false;
}

function sameFamily(
  a: EvidenceItem,
  b: EvidenceItem,
  families: EvidenceFamily[] | undefined,
): boolean {
  if (!families) return false;
  return families.some(
    (family) =>
      family.memberEvidenceIds.includes(a.evidenceId) &&
      family.memberEvidenceIds.includes(b.evidenceId),
  );
}

function parseTime(value: string | null): number | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
}

function buildDescription(kind: ContradictionKind, a: EvidenceItem, b: EvidenceItem): string {
  return `${a.evidenceId} states: "${a.statement}" — ${b.evidenceId} states: "${b.statement}". Flagged as a ${kind} disagreement; neither side is resolved as correct.`;
}

/** Deterministic, stable regardless of input pair order — sorts the two ids first. */
function buildContradictionId(kind: ContradictionKind, idA: string, idB: string): string {
  const [first, second] = [idA, idB].sort();
  return `contradiction:${kind}:${hashString(`${first}:${second}`)}`;
}

function orderedPair(a: EvidenceItem, b: EvidenceItem): [EvidenceItem, EvidenceItem] {
  return a.evidenceId <= b.evidenceId ? [a, b] : [b, a];
}

/**
 * Classifies exactly one already-entity-overlapping, already-not-same-family
 * evidentiary pair, or returns `null` if the pair doesn't actually
 * disagree. Every branch is a plain, declared, deterministic rule — no AI,
 * no fuzzy NLP beyond a fixed keyword list and a regex percent-claim
 * extraction reused in spirit (not imported) from `verification.ts`'s own
 * `extractPercentClaim`, kept as an independent copy so this module has no
 * dependency on Verification's internals.
 */
function classifyPair(a: EvidenceItem, b: EvidenceItem): ContradictionKind | null {
  const claimA = extractPercentClaim(a.statement);
  const claimB = extractPercentClaim(b.statement);

  // fact-vs-interpretation: a hard fact (a number, or a market-data quote)
  // next to someone's stated interpretation about the same entity — not
  // necessarily a numeric disagreement, but a real epistemic mismatch the
  // Result Builder must not conflate with either side alone.
  const aFactual = isFactual(a, claimA);
  const bFactual = isFactual(b, claimB);
  const aInterpretive = isInterpretive(a, claimA);
  const bInterpretive = isInterpretive(b, claimB);
  if ((aFactual && bInterpretive) || (bFactual && aInterpretive)) {
    return "fact-vs-interpretation";
  }

  if (claimA !== null && claimB !== null) {
    const sameSign = Math.sign(claimA) === Math.sign(claimB);
    const magnitude = Math.max(Math.abs(claimA), Math.abs(claimB));

    if (!sameSign && magnitude >= MIN_DIRECT_MAGNITUDE) {
      return a.sourceTier !== b.sourceTier ? "primary-vs-secondary" : "direct";
    }

    const gap = Math.abs(claimA - claimB);
    if (sameSign && gap >= SCOPE_MISMATCH_THRESHOLD) {
      return "scope-mismatch";
    }

    if (gap <= TIMING_MATCH_TOLERANCE) {
      const timeA = parseTime(a.publishedAt);
      const timeB = parseTime(b.publishedAt);
      if (timeA !== null && timeB !== null) {
        const hoursApart = Math.abs(timeA - timeB) / 3_600_000;
        if (hoursApart >= TIMING_MISMATCH_HOURS) return "timing-mismatch";
      }
    }

    return null; // claims roughly agree, no real disagreement
  }

  // At most one side has a hard number — fall back to a qualitative
  // sentiment read. A real disagreement here can't be typed more
  // specifically without a number on both sides, so it's "unresolved".
  const directionA = qualitativeDirection(a.statement);
  const directionB = qualitativeDirection(b.statement);
  if (directionA !== "neutral" && directionB !== "neutral" && directionA !== directionB) {
    return "unresolved";
  }

  return null;
}

/**
 * The Contradiction Engine (Phase 2C.2) — pairwise, deterministic
 * comparison over EVIDENTIARY evidence only (the Critical Data Integrity
 * Rule applies here too: a mock/fallback item can never manufacture a
 * "contradiction" against real evidence). Same-`EvidenceFamily` pairs are
 * skipped entirely before any classification runs — two copies of one wire
 * story are the same report, not a disagreement, no matter what a naive
 * text comparison might suggest.
 *
 * Both sides of every contradiction are always preserved in
 * `evidenceIds`/`description`; this module never decides which source is
 * correct, only that a real, structural disagreement exists and what shape
 * it takes.
 */
export function detectContradictions(
  evidence: EvidenceItem[],
  options: { families?: EvidenceFamily[] } = {},
): Contradiction[] {
  const evidentiary = evidence.filter((item) => isEvidentiaryProvenance(item.provenanceStatus));
  const contradictions: Contradiction[] = [];

  for (let i = 0; i < evidentiary.length; i += 1) {
    for (let j = i + 1; j < evidentiary.length; j += 1) {
      const itemA = evidentiary[i];
      const itemB = evidentiary[j];

      if (!sameEntity(itemA, itemB)) continue;
      if (sameFamily(itemA, itemB, options.families)) continue;

      const kind = classifyPair(itemA, itemB);
      if (!kind) continue;

      const [first, second] = orderedPair(itemA, itemB);
      contradictions.push({
        contradictionId: buildContradictionId(kind, first.evidenceId, second.evidenceId),
        kind,
        evidenceIds: [first.evidenceId, second.evidenceId],
        description: buildDescription(kind, first, second),
      });
    }
  }

  return contradictions;
}
