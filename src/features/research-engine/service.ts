import "server-only";
import { SourceRegistry } from "@/features/research-engine/sources/registry";
import { marketDataConnector } from "@/features/research-engine/sources/connectors/market-data-connector";
import { newsConnector } from "@/features/research-engine/sources/connectors/news-connector";
import { collectEvidenceFromConnectors } from "@/features/research-engine/collector";
import { normalizeCandidates } from "@/features/research-engine/normalizer";
import { runResearch } from "@/features/research-engine/orchestrator";
import { buildResearchPlan } from "@/features/research-engine/planner";
import { getCachedResult } from "@/features/research-engine/cache";
import type {
  EvidenceCollector,
  EvidenceItem,
  ResearchPlan,
  ResearchRequest,
  ResearchResult,
} from "@/features/research-engine/types";

/**
 * Registers every real Phase 2B connector. Not exported directly — callers
 * get it through `getDefaultResearchSourceRegistry()`/`runRealResearch()`
 * below, never by importing a connector file themselves, which is what
 * keeps the Orchestrator/Collector genuinely connector-agnostic in
 * practice, not just in type shape.
 */
function buildDefaultRegistry(): SourceRegistry {
  const registry = new SourceRegistry();
  registry.register(marketDataConnector);
  registry.register(newsConnector);
  return registry;
}

const defaultRegistry = buildDefaultRegistry();

/** Metadata-only accessor (e.g. for a future admin/diagnostic surface) — never invokes a connector. */
export function getDefaultResearchSourceRegistry(): SourceRegistry {
  return defaultRegistry;
}

/**
 * The real (Phase 2B) `EvidenceCollector` — resolves connectors through the
 * default registry, executes them via the bounded Collector, and
 * normalizes their raw candidates into `EvidenceItem[]`. Satisfies Phase
 * 2A's exact `EvidenceCollector` contract (`(plan) => Promise<EvidenceItem[]>`),
 * so `runResearch()` itself never needs to know this is "real" versus a
 * test's fake one.
 */
const collectRealEvidence: EvidenceCollector = async (
  plan: ResearchPlan,
): Promise<EvidenceItem[]> => {
  const outcome = await collectEvidenceFromConnectors(plan, defaultRegistry);
  return normalizeCandidates(outcome.candidates, plan);
};

/**
 * The Research Engine's server-only production entry point (Phase 2B).
 * Deliberately NOT wired into any route, Server Action, Dashboard
 * component, or Ask Wavjor path yet — that integration is explicitly out
 * of scope for this phase. Exists so a future integration pass has exactly
 * one function to call, matching every other feature's `service.ts`
 * entry-point convention already established in this codebase
 * (`ai-analysis/service.ts`, `intelligence-engine/service.ts`).
 */
export async function runRealResearch(request: ResearchRequest): Promise<ResearchResult> {
  return runResearch(request, { collectEvidence: collectRealEvidence });
}

/**
 * Phase 2C.3 — reads whatever `runRealResearch()` already cached for this
 * exact `request` (same `ResearchPlan.cacheFingerprint` `cache.ts` keys on),
 * WITHOUT ever running collection itself. Returns `null` for "no research
 * has completed for this yet," which is an honest, valid state — never
 * triggers a fetch as a side effect. This is what lets a Dashboard show
 * research availability/status for a finding without blocking page load or
 * silently starting a paid collection run.
 */
export function peekCachedResearchResult(request: ResearchRequest): ResearchResult | null {
  const plan = buildResearchPlan(request);
  return getCachedResult(plan.cacheFingerprint);
}
