import type { CostBudgetClass } from "@/features/intelligence-engine/brain/types";
import type { SignalEntity, SignalEntityType } from "@/features/intelligence-engine/types";
import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type {
  ResearchPlan,
  SourceClass,
  SourceProvenanceStatus,
} from "@/features/research-engine/types";

export type { SourceClass, SourceProvenanceStatus };
export { isEvidentiaryProvenance };

export type SourceLicensing = {
  displayable: boolean;
  requiresAttribution: boolean;
  cacheable: boolean;
};

export type SourceDescriptor = {
  sourceId: string;
  sourceClass: SourceClass;
  /** 1 = primary/official, 2 = high-quality secondary, 3 = weak signal — mirrors the Architecture Review's practical hierarchy (§"Source Philosophy"). */
  authorityTier: 1 | 2 | 3;
  supportedEntityTypes: SignalEntityType[];
  freshnessSlaMinutes: number;
  rateLimitPerMinute: number;
  costClass: CostBudgetClass;
  licensing: SourceLicensing;
  /** False for a connector that structurally can never produce evidentiary output — the Registry filters these out for research purposes even before invoking them. Both Phase 2B connectors are `true` (each can produce real `LIVE` data); this exists for a future connector class that would never be worth registering for research at all. */
  canProduceEvidentiaryResults: boolean;
};

export type ConnectorQuery = {
  plan: ResearchPlan;
  entity: SignalEntity;
};

export type ConnectorBudget = {
  costCeiling: CostBudgetClass;
  timeoutMs: number;
  /**
   * Honesty note: the underlying `lib/market-data.ts`/`lib/news-data.ts`
   * functions Phase 2B's connectors wrap do not accept an `AbortSignal`
   * (their own internal `fetch` calls use a hardcoded `AbortSignal.timeout`)
   * — this connector interface still carries a signal for forward
   * compatibility with a future connector built directly against `fetch`,
   * but Phase 2B's two connectors do not thread it into the wrapped
   * library calls. Real timeout enforcement for those two happens one level
   * up, in the Collector (`withTimeout()`), which races the whole
   * `connector.fetch()` call and simply stops waiting on it.
   */
  signal: AbortSignal;
};

export type RawEvidenceCandidate = {
  sourceId: string;
  sourceClass: SourceClass;
  provenanceStatus: SourceProvenanceStatus;
  /** The exact entity this candidate was fetched for — carried through explicitly rather than re-derived from `payload`, so the Normalizer never has to guess which real, queried entity a candidate is about. */
  entity: SignalEntity;
  /** Connector-specific, opaque to everything downstream except this same connector's own Normalizer mapping function. */
  payload: unknown;
  fetchedAt: string;
};

export type ConnectorFailure = { sourceId: string; reason: string };

export type ConnectorResult = {
  sourceId: string;
  candidates: RawEvidenceCandidate[];
  /** Non-null when something went wrong — may still coexist with a non-empty `candidates` (a partial success), matching the Collector's "tolerate partial connector failures" requirement. */
  failure: ConnectorFailure | null;
  durationMs: number;
};

export interface SourceConnector {
  readonly descriptor: SourceDescriptor;
  supports(entity: SignalEntity): boolean;
  fetch(query: ConnectorQuery, budget: ConnectorBudget): Promise<ConnectorResult>;
}
