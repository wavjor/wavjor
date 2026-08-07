import type {
  MemoryConfidence,
  MemoryPayload,
  MemoryRecord,
  MemoryRetrievalQuery,
  MemoryScope,
  MemoryWriteCandidate,
} from "@/features/memory-engine/types";
import { getDecayPolicy } from "@/features/memory-engine/taxonomy";

/** Test-only fixture builders for the Memory Engine — never imported by production code. Mirrors research-engine/test-fixtures.ts's own conventions. */

/**
 * A single shared timestamp for every fixture that doesn't override its own
 * time field, so two fixtures built moments apart in the same test never
 * compare as "one strictly newer than the other" by real clock accident —
 * the same reasoning `research-engine/test-fixtures.ts`'s own
 * `FIXED_TIMESTAMP` documents.
 */
export const FIXED_TIMESTAMP = "2026-01-01T00:00:00.000Z";

/** A deterministic, test-injectable id generator — same sequence every run, unlike `orchestrator.ts`'s production `Date.now()`-suffixed default. */
export function createSequentialIdGenerator(prefix = "mem"): () => string {
  let counter = 0;
  return () => {
    counter += 1;
    return `${prefix}-${counter}`;
  };
}

export function buildUserPrivateScope(overrides: Partial<{ userId: string }> = {}): MemoryScope {
  return { kind: "user-private", userId: overrides.userId ?? "user-1" };
}

export function buildPortfolioScope(
  overrides: Partial<{ userId: string; portfolioId: string }> = {},
): MemoryScope {
  return {
    kind: "portfolio-specific",
    userId: overrides.userId ?? "user-1",
    portfolioId: overrides.portfolioId ?? "portfolio-1",
  };
}

export function buildAssetScope(symbol = "NVDA"): MemoryScope {
  return { kind: "asset-specific", symbol };
}

export function buildMarketWideScope(): MemoryScope {
  return { kind: "market-wide" };
}

export function buildSystemGlobalScope(): MemoryScope {
  return { kind: "system-global" };
}

export function buildConfidence(overrides: Partial<MemoryConfidence> = {}): MemoryConfidence {
  return {
    score: 60,
    basis: "single-observation",
    observationCount: 1,
    ...overrides,
  };
}

type PayloadOverrides<T extends MemoryPayload["type"]> = Partial<
  Extract<MemoryPayload, { type: T }>
>;

export function buildInferredPreferencePayload(
  overrides: PayloadOverrides<"INFERRED_PREFERENCE"> = {},
): MemoryPayload {
  return {
    type: "INFERRED_PREFERENCE",
    key: "crypto-alert-sensitivity",
    value: "low",
    evidenceCount: 1,
    ...overrides,
  };
}

export function buildExplicitPreferencePayload(
  overrides: PayloadOverrides<"EXPLICIT_PREFERENCE"> = {},
): MemoryPayload {
  return {
    type: "EXPLICIT_PREFERENCE",
    key: "crypto-alert-sensitivity",
    value: "high",
    ...overrides,
  };
}

export function buildPriorFindingPayload(
  overrides: PayloadOverrides<"PRIOR_FINDING"> = {},
): MemoryPayload {
  return {
    type: "PRIOR_FINDING",
    evaluator: "concentration",
    direction: "negative",
    strengthAtObservation: "moderate",
    ...overrides,
  };
}

export function buildRecurrencePayload(
  overrides: PayloadOverrides<"RECURRENCE"> = {},
): MemoryPayload {
  return {
    type: "RECURRENCE",
    occurrenceCount: 1,
    firstSeenAt: FIXED_TIMESTAMP,
    trend: "new",
    ...overrides,
  };
}

export function buildPriorResearchPayload(
  overrides: PayloadOverrides<"PRIOR_RESEARCH"> = {},
): MemoryPayload {
  return {
    type: "PRIOR_RESEARCH",
    cacheFingerprint: "fp-1",
    questionFingerprint: "q-1",
    lastStatus: "SUFFICIENT",
    ...overrides,
  };
}

export function buildDismissalPayload(
  overrides: PayloadOverrides<"DISMISSAL"> = {},
): MemoryPayload {
  return {
    type: "DISMISSAL",
    findingId: "finding-1",
    dismissedSeverityFloor: "MEDIUM",
    ...overrides,
  };
}

export function buildMemoryWriteCandidate(
  overrides: Partial<MemoryWriteCandidate> = {},
): MemoryWriteCandidate {
  return {
    type: "INFERRED_PREFERENCE",
    scope: buildUserPrivateScope(),
    source: "user-interaction",
    subjectKey: "crypto-alert-sensitivity",
    relatedEntities: [],
    relatedFindingIds: [],
    relatedResearchIds: [],
    relatedCacheFingerprint: null,
    payload: buildInferredPreferencePayload(),
    confidence: buildConfidence(),
    explicitExpiresAt: null,
    writtenBy: { engine: "user-interaction", version: "test" },
    ...overrides,
  };
}

export function buildMemoryRecord(overrides: Partial<MemoryRecord> = {}): MemoryRecord {
  const base = buildMemoryWriteCandidate(overrides);
  return {
    ...base,
    id: "mem-fixture-1",
    status: "ACTIVE",
    createdAt: FIXED_TIMESTAMP,
    lastObservedAt: FIXED_TIMESTAMP,
    lastAccessedAt: null,
    decayPolicy: getDecayPolicy(base.type),
    supersedes: null,
    ...overrides,
  };
}

export function buildRetrievalQuery(
  overrides: Partial<MemoryRetrievalQuery> = {},
): MemoryRetrievalQuery {
  return {
    scope: buildUserPrivateScope(),
    maxResults: 10,
    purpose: "dashboard-badge",
    ...overrides,
  };
}
