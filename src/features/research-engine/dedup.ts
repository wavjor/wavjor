import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type {
  EvidenceFamily,
  EvidenceFamilyReason,
  EvidenceItem,
} from "@/features/research-engine/types";

const NEAR_DUPLICATE_JACCARD_THRESHOLD = 0.6;
const SHINGLE_SIZE = 3;

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Word-level shingles (overlapping N-grams) — a bounded, deterministic basis for near-duplicate text similarity. No ML, no external library. */
function shingles(text: string, size: number): Set<string> {
  const words = text.split(" ").filter(Boolean);
  if (words.length < size) return words.length > 0 ? new Set([words.join(" ")]) : new Set();
  const result = new Set<string>();
  for (let index = 0; index + size <= words.length; index += 1) {
    result.add(words.slice(index, index + size).join(" "));
  }
  return result;
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const value of a) {
    if (b.has(value)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function isNearDuplicate(a: EvidenceItem, b: EvidenceItem): boolean {
  const shinglesA = shingles(normalizeText(a.statement), SHINGLE_SIZE);
  const shinglesB = shingles(normalizeText(b.statement), SHINGLE_SIZE);
  if (shinglesA.size === 0 || shinglesB.size === 0) return false;
  return jaccardSimilarity(shinglesA, shinglesB) >= NEAR_DUPLICATE_JACCARD_THRESHOLD;
}

function areRelated(a: EvidenceItem, b: EvidenceItem): boolean {
  return a.contentFingerprint === b.contentFingerprint || isNearDuplicate(a, b);
}

/** How "complete" an item's own provenance is — used only as a late tie-break in canonical selection (criterion 5), never as a primary signal. */
function completenessScore(item: EvidenceItem): number {
  let score = 0;
  if (item.sourceUrl) score += 1;
  if (item.publishedAt) score += 1;
  if (item.entityRefs.length > 0) score += 1;
  return score;
}

type CanonicalRuleId =
  | "evidentiary-over-non-evidentiary"
  | "primary-over-secondary"
  | "stronger-authority"
  | "earlier-publication"
  | "more-complete-provenance"
  | "id-tie-break";

const CANONICAL_RULE_REASON: Record<CanonicalRuleId, string> = {
  "evidentiary-over-non-evidentiary":
    "Evidentiary (LIVE/CACHED_LIVE) source outranks non-evidentiary content.",
  "primary-over-secondary": "Primary source outranks a secondary report about the same fact.",
  "stronger-authority": "Stronger source authority tier.",
  "earlier-publication": "Earlier publication time — the original report, not a later repeat.",
  "more-complete-provenance": "More complete provenance (URL, publish date, entity references).",
  "id-tie-break": "Deterministic id tie-break — every other criterion was equal.",
};

/**
 * Canonical selection order (Architecture Review §9), applied as a
 * deterministic comparator: evidentiary status, then primary/secondary
 * tier, then source authority tier, then earlier publication time, then
 * provenance completeness, then a stable id tie-break. Returns which rule
 * actually decided the comparison so the caller can report a human-readable
 * `canonicalSelectionReason`.
 */
function compareForCanonical(
  a: EvidenceItem,
  b: EvidenceItem,
): { result: number; rule: CanonicalRuleId } {
  const evidentiaryA = isEvidentiaryProvenance(a.provenanceStatus) ? 1 : 0;
  const evidentiaryB = isEvidentiaryProvenance(b.provenanceStatus) ? 1 : 0;
  if (evidentiaryA !== evidentiaryB) {
    return { result: evidentiaryB - evidentiaryA, rule: "evidentiary-over-non-evidentiary" };
  }

  const primaryA = a.sourceTier === "primary" ? 1 : 0;
  const primaryB = b.sourceTier === "primary" ? 1 : 0;
  if (primaryA !== primaryB) {
    return { result: primaryB - primaryA, rule: "primary-over-secondary" };
  }

  if (a.sourceAuthorityTier !== b.sourceAuthorityTier) {
    return { result: a.sourceAuthorityTier - b.sourceAuthorityTier, rule: "stronger-authority" };
  }

  if (a.publishedAt && b.publishedAt) {
    const diff = new Date(a.publishedAt).getTime() - new Date(b.publishedAt).getTime();
    if (diff !== 0) return { result: diff, rule: "earlier-publication" };
  }

  const completenessDiff = completenessScore(b) - completenessScore(a);
  if (completenessDiff !== 0) {
    return { result: completenessDiff, rule: "more-complete-provenance" };
  }

  return { result: a.evidenceId.localeCompare(b.evidenceId), rule: "id-tie-break" };
}

function selectCanonical(members: EvidenceItem[]): { canonical: EvidenceItem; reason: string } {
  let best = members[0];
  let bestRule: CanonicalRuleId = "id-tie-break";
  for (const candidate of members.slice(1)) {
    const { result, rule } = compareForCanonical(candidate, best);
    if (result < 0) {
      best = candidate;
      bestRule = rule;
    }
  }
  return { canonical: best, reason: CANONICAL_RULE_REASON[bestRule] };
}

/**
 * The Deduplication Engine — groups evidence items into families via
 * connected components (BFS) over an "is this the same underlying report"
 * relation (exact content-fingerprint match, or bounded near-duplicate text
 * similarity). Deterministic, bounded (word-shingle Jaccard similarity, no
 * ML, no external service) — appropriate at the small per-plan evidence
 * counts (`maximumSourceCount`, capped at 10) this engine ever deals with.
 *
 * This is the single structural guarantee behind
 * `ResearchResult.independentSourceCount` never being inflated by repeated
 * reporting: ten near-identical wire-service copies become one family with
 * ten `memberEvidenceIds`, contributing 1 to the independent count, not 10.
 */
export function buildEvidenceFamilies(items: EvidenceItem[]): EvidenceFamily[] {
  const n = items.length;
  const visited = new Array<boolean>(n).fill(false);
  const families: EvidenceFamily[] = [];

  for (let seedIndex = 0; seedIndex < n; seedIndex += 1) {
    if (visited[seedIndex]) continue;

    const componentIndices = [seedIndex];
    visited[seedIndex] = true;
    const queue = [seedIndex];

    while (queue.length > 0) {
      const current = queue.shift() as number;
      for (let candidateIndex = 0; candidateIndex < n; candidateIndex += 1) {
        if (visited[candidateIndex]) continue;
        if (areRelated(items[current], items[candidateIndex])) {
          visited[candidateIndex] = true;
          componentIndices.push(candidateIndex);
          queue.push(candidateIndex);
        }
      }
    }

    const members = componentIndices.map((index) => items[index]);
    const reason: EvidenceFamilyReason =
      members.length === 1
        ? "single-item-family"
        : members.every((member) => member.contentFingerprint === members[0].contentFingerprint)
          ? "identical-fingerprint"
          : "near-duplicate-text";

    const { canonical, reason: canonicalSelectionReason } = selectCanonical(members);

    families.push({
      familyId: `family:${canonical.evidenceId}`,
      canonicalEvidenceId: canonical.evidenceId,
      memberEvidenceIds: members.map((member) => member.evidenceId),
      reason,
      canonicalSelectionReason,
      contributesIndependentSource: isEvidentiaryProvenance(canonical.provenanceStatus),
    });
  }

  return families;
}
