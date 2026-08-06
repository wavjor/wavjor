import { hashString } from "@/features/research-engine/hash";
import type {
  EvidenceCollector,
  EvidenceItem,
  ResearchRequest,
  SourceQualityAssessment,
} from "@/features/research-engine/types";
import type {
  ConnectorFailure,
  ConnectorResult,
  RawEvidenceCandidate,
  SourceConnector,
  SourceDescriptor,
  SourceProvenanceStatus,
} from "@/features/research-engine/sources/types";
import type { SignalEntity } from "@/features/intelligence-engine/types";

/** Test-only fixture builders for the Research Engine — never imported by production code. Mirrors `brain/test-fixtures.ts`'s own conventions. */

/**
 * Computed once at module load, not per-call — every fixture item that
 * doesn't override `publishedAt`/`retrievedAt` shares this exact timestamp,
 * so two fixture items built moments apart in the same test never compare
 * as "one strictly newer than the other." That comparison matters now
 * (Phase 2B's `checkNotSuperseded` verification check looks for exactly
 * that pattern) — without a fixed shared timestamp, a test building several
 * default-timestamped items would be flakily exposed to real millisecond
 * timing, which a fixture must never be.
 */
const FIXED_TIMESTAMP = new Date().toISOString();

export function buildResearchRequest(overrides: Partial<ResearchRequest> = {}): ResearchRequest {
  return {
    findingId: "test-finding-1",
    researchRequired: true,
    researchPriority: "HIGH",
    researchQuestion: "What likely caused this move?",
    knownEvidenceIds: [],
    missingEvidenceTypes: ["news"],
    targetEntities: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
    sourceQualityMinimum: "MEDIUM",
    maximumSourceCount: 3,
    maximumCostClass: "LOW",
    stoppingCondition: "Stop once one credible source directly addresses the research question.",
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    ...overrides,
  };
}

let evidenceCounter = 0;

/**
 * Defaults `provenanceStatus` to `"LIVE"` and `sourceAuthorityTier` to `2`
 * — every existing Phase 2A test built its evidence via this function
 * without ever mentioning either field, so this default is what keeps
 * every one of those 51 original assertions (evidentiary-status-blind, by
 * construction) passing unchanged now that `EvidenceItem` carries real
 * provenance. A test exercising Phase 2B's evidentiary filtering
 * explicitly overrides `provenanceStatus`.
 */
export function buildEvidenceItem(overrides: Partial<EvidenceItem> = {}): EvidenceItem {
  evidenceCounter += 1;
  const statement = overrides.statement ?? "Test statement.";
  return {
    evidenceId: `test-evidence-${evidenceCounter}`,
    sourceId: "test-source",
    sourceClass: "high-quality-news",
    sourceUrl: "https://example.com/article",
    title: "Test headline",
    statement,
    publishedAt: FIXED_TIMESTAMP,
    retrievedAt: FIXED_TIMESTAMP,
    entityRefs: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
    evidenceType: "news",
    directness: "direct",
    sourceTier: "secondary",
    provenanceStatus: "LIVE",
    sourceAuthorityTier: 2,
    contentFingerprint: hashString(statement.toLowerCase().trim()),
    ...overrides,
  };
}

/**
 * A fake, in-memory `EvidenceCollector` — returns a fixed evidence set
 * regardless of the plan it's called with, purely to validate the
 * Orchestrator's pipeline end-to-end without any real connector. Never used
 * outside tests; this is the literal stand-in the task description calls
 * for ("the orchestrator must use a fake in-memory connector that returns
 * deterministic fixture evidence").
 */
export function buildFakeCollector(evidence: EvidenceItem[]): EvidenceCollector {
  return async () => evidence;
}

/** A fake collector that always throws — for exercising the Orchestrator's failure-isolation path. */
export function buildThrowingCollector(message: string): EvidenceCollector {
  return async () => {
    throw new Error(message);
  };
}

// ---------------------------------------------------------------------------
// Source layer fixtures (Registry / Connectors / Collector)
// ---------------------------------------------------------------------------

export function buildSourceDescriptor(overrides: Partial<SourceDescriptor> = {}): SourceDescriptor {
  return {
    sourceId: "test-connector",
    sourceClass: "high-quality-news",
    authorityTier: 2,
    supportedEntityTypes: ["holding", "watchlist-asset"],
    freshnessSlaMinutes: 5,
    rateLimitPerMinute: 30,
    costClass: "ZERO",
    licensing: { displayable: true, requiresAttribution: false, cacheable: true },
    canProduceEvidentiaryResults: true,
    ...overrides,
  };
}

export function buildRawEvidenceCandidate(
  overrides: Partial<RawEvidenceCandidate> = {},
): RawEvidenceCandidate {
  return {
    sourceId: "test-connector",
    sourceClass: "high-quality-news",
    provenanceStatus: "LIVE",
    entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
    payload: {
      headline: "Test headline",
      source: "Test Source",
      url: "https://example.com/a",
      publishedAt: "Just now",
    },
    fetchedAt: FIXED_TIMESTAMP,
    ...overrides,
  };
}

/**
 * A fully in-memory `SourceConnector` — never performs I/O. Used by
 * `registry.test.ts`/`collector.test.ts` so those modules can be exercised
 * without depending on the two real connectors (which themselves wrap real
 * `lib/market-data.ts`/`lib/news-data.ts` functions).
 */
export function buildFakeConnector(
  options: {
    descriptor?: Partial<SourceDescriptor>;
    supports?: (entity: SignalEntity) => boolean;
    candidates?: RawEvidenceCandidate[];
    failure?: ConnectorFailure | null;
    delayMs?: number;
    throwError?: Error;
  } = {},
): SourceConnector {
  const descriptor = buildSourceDescriptor(options.descriptor);
  return {
    descriptor,
    supports: options.supports ?? ((entity) => Boolean(entity.symbol)),
    async fetch(): Promise<ConnectorResult> {
      if (options.delayMs) {
        await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      }
      if (options.throwError) throw options.throwError;
      return {
        sourceId: descriptor.sourceId,
        candidates: options.candidates ?? [],
        failure: options.failure ?? null,
        durationMs: 0,
      };
    },
  };
}

export const ALL_PROVENANCE_STATUSES: SourceProvenanceStatus[] = [
  "LIVE",
  "CACHED_LIVE",
  "FALLBACK",
  "MOCK",
  "ILLUSTRATIVE",
  "UNAVAILABLE",
];

// ---------------------------------------------------------------------------
// Quality / Ranking / Confidence fixtures (Phase 2C.1)
// ---------------------------------------------------------------------------

/** A neutral, fully-populated `SourceQualityAssessment` — lets `ranking.test.ts`/`confidence.test.ts` construct quality input without depending on `quality.ts`'s own exact scoring formula. */
export function buildSourceQualityAssessment(
  overrides: Partial<SourceQualityAssessment> = {},
): SourceQualityAssessment {
  return {
    evidenceId: "test-evidence-1",
    dimensions: {
      primaryAuthority: 70,
      directness: 70,
      reputation: 70,
      historicalReliability: null,
      recency: 70,
      specificity: 50,
      independence: 70,
      transparency: 70,
      corroboration: 40,
      conflictOfInterest: 20,
    },
    compositeScore: 65,
    compositeTier: 2,
    ...overrides,
  };
}
