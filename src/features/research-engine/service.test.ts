import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearResearchCache } from "@/features/research-engine/cache";
import { buildResearchRequest } from "@/features/research-engine/test-fixtures";

/**
 * The one true end-to-end test: `runRealResearch()` wired to the real
 * default registry (real market-data + news connectors), through the real
 * Collector, Normalizer, Dedup Engine, and Verification — exactly the path
 * a future Dashboard/Ask Wavjor integration would call. No live network is
 * ever used: `VITE_FMP_API_KEY` stays unset for the "fallback" cases
 * (`getQuotes()`/`getNewsForSymbol()` degrade to their real simulated/mock
 * paths with zero network calls), and `global.fetch` is mocked for the
 * "real" cases, matching every other test in this suite.
 */
describe("runRealResearch (Phase 2B end-to-end)", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    clearResearchCache();
    delete process.env.VITE_FMP_API_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("produces a valid ResearchResult from the real registry when only simulated/mock data is available (no FMP key)", async () => {
    const { runRealResearch } = await import("@/features/research-engine/service");
    const request = buildResearchRequest({
      targetEntities: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
      missingEvidenceTypes: ["news"],
      maximumSourceCount: 5,
      stoppingCondition: "exhaust all available sources",
    });

    const result = await runRealResearch(request);

    // Real connectors ran for real (market-data -> FALLBACK, news -> MOCK)
    // — both non-evidentiary, so the honest, correct result is
    // INSUFFICIENT_EVIDENCE, never a promoted mock/fallback answer.
    expect(result.status).toBe("INSUFFICIENT_EVIDENCE");
    expect(result.supportingEvidenceIds).toEqual([]);
    expect(result.costMetadata.sourcesCollected).toBeGreaterThan(0);
  });

  it("produces a COMPLETED result with real evidentiary support when FMP returns real data", async () => {
    global.fetch = vi.fn(async (url: string | URL) => {
      const href = url.toString();
      if (href.includes("/stable/quote")) {
        return {
          ok: true,
          json: async () => [
            { symbol: "NVDA", name: "NVIDIA Corporation", price: 142.18, changePercentage: 2.34 },
          ],
        } as Response;
      }
      if (href.includes("/stable/news/stock") && !href.includes("stock-latest")) {
        return {
          ok: true,
          json: async () => [
            {
              symbol: "NVDA",
              publishedDate: new Date().toISOString(),
              title: "NVIDIA announces strong quarterly results",
              site: "Reuters",
              url: "https://reuters.com/nvda-earnings",
            },
          ],
        } as Response;
      }
      return { ok: false, json: async () => ({}) } as Response;
    }) as unknown as typeof fetch;
    process.env.VITE_FMP_API_KEY = "test-key";

    const { runRealResearch } = await import("@/features/research-engine/service");
    const request = buildResearchRequest({
      targetEntities: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
      missingEvidenceTypes: ["news"],
      maximumSourceCount: 5,
      stoppingCondition: "exhaust all available sources",
    });

    const result = await runRealResearch(request);

    expect(result.status).toBe("COMPLETED");
    expect(result.sourceCount).toBeGreaterThan(0);
    expect(result.independentSourceCount).toBeGreaterThan(0);
  });

  it("getDefaultResearchSourceRegistry() exposes both real connectors, deterministically ordered", async () => {
    const { getDefaultResearchSourceRegistry } = await import("@/features/research-engine/service");
    const descriptors = getDefaultResearchSourceRegistry().describe();
    expect(descriptors.map((d) => d.sourceId)).toEqual(["internal:market-data", "internal:news"]);
  });
});

/**
 * Phase 2C.3 — `peekCachedResearchResult()` is the ONLY research-status
 * lookup this codebase's Dashboard integration ever calls automatically
 * (`getResearchStatusForFindingAction()`, `research-engine/actions.ts`).
 * These tests establish, at the function-signature level, why that's honest:
 * `peekCachedResearchResult` takes only a `ResearchRequest` — no
 * `collectEvidence`/`EvidenceCollector` parameter exists for it to invoke —
 * so it is structurally incapable of running a collection pass, which is
 * what "the Dashboard never auto-runs research" actually reduces to.
 */
describe("peekCachedResearchResult (Phase 2C.3 — read-only status; never runs collection)", () => {
  beforeEach(() => {
    clearResearchCache();
  });

  it("returns null, honestly, when nothing has ever been cached for this request", async () => {
    const { peekCachedResearchResult } = await import("@/features/research-engine/service");
    expect(
      peekCachedResearchResult(buildResearchRequest({ findingId: "never-researched" })),
    ).toBeNull();
  });

  it("reads back the exact ResearchResult a prior run() cached — the Dashboard would see the same result Ask Wavjor's context also reads", async () => {
    const { runResearch } = await import("@/features/research-engine/orchestrator");
    const { peekCachedResearchResult } = await import("@/features/research-engine/service");
    const { buildEvidenceItem, buildFakeCollector } =
      await import("@/features/research-engine/test-fixtures");

    const request = buildResearchRequest({
      findingId: "peek-test",
      missingEvidenceTypes: ["news"],
    });
    const produced = await runResearch(request, {
      collectEvidence: buildFakeCollector([buildEvidenceItem({ evidenceType: "news" })]),
    });

    const peeked = peekCachedResearchResult(
      buildResearchRequest({ findingId: "peek-test", missingEvidenceTypes: ["news"] }),
    );
    expect(peeked).toEqual(produced);
  });

  it("repeated calls never mutate the cache or collect evidence as a side effect — calling it twice is as inert as calling it once", async () => {
    const { peekCachedResearchResult } = await import("@/features/research-engine/service");
    const request = buildResearchRequest({ findingId: "peek-idempotent" });
    expect(peekCachedResearchResult(request)).toBeNull();
    expect(peekCachedResearchResult(request)).toBeNull();
  });
});
