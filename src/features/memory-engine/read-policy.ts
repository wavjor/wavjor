import type {
  MemoryConflict,
  MemoryRecord,
  MemoryRetrievalQuery,
  MemoryRetrievalResult,
  MemoryScope,
} from "@/features/memory-engine/types";
import { scopeEquals } from "@/features/memory-engine/types";
import { applyDecay } from "@/features/memory-engine/decay";
import { rankMemories } from "@/features/memory-engine/ranking";

function isValidScope(scope: MemoryScope): boolean {
  switch (scope.kind) {
    case "user-private":
      return Boolean(scope.userId);
    case "portfolio-specific":
      return Boolean(scope.userId) && Boolean(scope.portfolioId);
    case "asset-specific":
      return Boolean(scope.symbol);
    case "market-wide":
    case "system-global":
      return true;
    default:
      return false;
  }
}

function emptyResult(query: MemoryRetrievalQuery, now: string): MemoryRetrievalResult {
  return {
    records: [],
    truncated: false,
    conflicts: [],
    retrievedAt: now,
    queryEchoedScope: query.scope,
  };
}

/**
 * Pure, deterministic read path: given a query and the raw candidate
 * records/conflicts a repository already fetched for `query.scope`, decide
 * exactly what the caller gets back. Never calls a repository itself
 * (that's the orchestrator's job) and never calls AI/embeddings — only
 * filtering, decay, and weighted ranking.
 */
export function buildRetrievalResult(
  query: MemoryRetrievalQuery,
  candidateRecords: MemoryRecord[],
  candidateConflicts: MemoryConflict[],
  now: string,
): MemoryRetrievalResult {
  if (!isValidScope(query.scope)) {
    return emptyResult(query, now);
  }
  if (!Number.isFinite(query.maxResults) || query.maxResults <= 0) {
    return emptyResult(query, now);
  }

  // Hard re-validation — never trust the repository's own filtering alone.
  // This is the second of the two independent checks the "no cross-user
  // leakage" guarantee is built on (the first is the repository's own
  // scoped lookup).
  let filtered = candidateRecords.filter((record) => scopeEquals(record.scope, query.scope));

  if (query.types?.length) {
    const allowed = new Set(query.types);
    filtered = filtered.filter((record) => allowed.has(record.type));
  }

  if (query.relatedFindingIds?.length || query.relatedEntities?.length) {
    const findingIds = new Set(query.relatedFindingIds ?? []);
    const symbols = new Set(
      (query.relatedEntities ?? [])
        .map((entity) => entity.symbol)
        .filter((symbol): symbol is string => Boolean(symbol)),
    );
    filtered = filtered.filter(
      (record) =>
        record.relatedFindingIds.some((id) => findingIds.has(id)) ||
        record.relatedEntities.some((entity) => entity.symbol && symbols.has(entity.symbol)),
    );
  }

  const decayedEntries = filtered.map((record) => ({ record, decayed: applyDecay(record, now) }));

  const visible = decayedEntries.filter(({ record, decayed }) => {
    if (
      record.status === "SUPERSEDED" ||
      record.status === "ARCHIVED" ||
      record.status === "DELETED"
    ) {
      return false;
    }
    // A conflicted record is always surfaced — both sides of an active
    // disagreement are exactly the kind of context a caller needs to see,
    // regardless of `includeStale`.
    if (record.status === "CONFLICTED") return true;
    if (decayed.effectiveStatus === "EXPIRED") return false;
    if (decayed.effectiveStatus === "STALE" && !query.includeStale) return false;
    return true;
  });

  const withConfidenceFloor =
    query.minConfidence === undefined
      ? visible
      : visible.filter(({ decayed }) => decayed.effectiveConfidence >= query.minConfidence!);

  const ranked = rankMemories(
    withConfidenceFloor.map(({ record }) => record),
    query,
    now,
  );

  const truncated = ranked.length > query.maxResults;
  const records = ranked.slice(0, query.maxResults).map((entry) => entry.record);

  const visibleIds = new Set(withConfidenceFloor.map(({ record }) => record.id));
  const conflicts = candidateConflicts.filter(
    (conflict) =>
      conflict.resolvedAt === null &&
      (visibleIds.has(conflict.recordIds[0]) || visibleIds.has(conflict.recordIds[1])),
  );

  return {
    records,
    truncated,
    conflicts,
    retrievedAt: now,
    queryEchoedScope: query.scope,
  };
}
