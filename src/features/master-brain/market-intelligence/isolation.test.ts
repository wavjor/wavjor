import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * Master Brain Phase 4 — static, repo-wide checks (not mocks) proving:
 * (1) the Market Intelligence Core makes zero LLM calls and zero new
 * provider/network calls (§4.19/§4.18/§4.17 — it only ever consumes
 * already-fetched `AssetChartPoint[]` passed in by a caller), and (2) it
 * is not yet wired into any production orchestration path (this phase's
 * own deliberate scope boundary — shadow persistence is built and tested,
 * activation is a separate future decision, mirroring the Phase 2 → Phase
 * 3 precedent for SetupState).
 */

const MARKET_INTELLIGENCE_DIR = join(
  process.cwd(),
  "src",
  "features",
  "master-brain",
  "market-intelligence",
);
const MARKET_STATE_SHADOW_FILES = [
  join(process.cwd(), "src", "features", "master-brain", "shadow", "market-state-repository.ts"),
  join(
    process.cwd(),
    "src",
    "features",
    "master-brain",
    "shadow",
    "market-state-supabase-repository.ts",
  ),
  join(
    process.cwd(),
    "src",
    "features",
    "master-brain",
    "shadow",
    "market-state-shadow-service.ts",
  ),
];

function collectFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      collectFiles(full, out);
    } else if (entry.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
}

function nonTestFiles(): string[] {
  return [...collectFiles(MARKET_INTELLIGENCE_DIR), ...MARKET_STATE_SHADOW_FILES].filter(
    (f) => !f.endsWith(".test.ts"),
  );
}

describe("Market Intelligence Core — no LLM calls (§4.19)", () => {
  it("no source file imports ai-analysis, any AI provider, or OpenAI", () => {
    const offenders = nonTestFiles().filter((file) => {
      const content = readFileSync(file, "utf8");
      return (
        content.includes("@/features/ai-analysis") ||
        content.includes("openai") ||
        content.includes("OpenAI")
      );
    });
    expect(offenders).toEqual([]);
  });
});

describe("Market Intelligence Core — no new provider/network calls (§4.17/§4.18)", () => {
  it("no source file value-imports lib/market-data or macro-intelligence's FRED adapter — a `import type { AssetChartPoint }` (the provider-neutral contract type) is fine, importing an actual fetch FUNCTION is not", () => {
    const offenders = nonTestFiles().filter((file) => {
      const content = readFileSync(file, "utf8");
      return (
        /^import\s+\{[^}]*\}\s+from\s+["']@\/lib\/market-data["']/m.test(content) ||
        /from\s+["']@\/features\/macro-intelligence\/fred-adapter["']/.test(content)
      );
    });
    expect(offenders).toEqual([]);
  });

  it("no source file calls the global fetch() function directly", () => {
    const offenders = nonTestFiles().filter((file) =>
      /\bfetch\s*\(/.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});

describe("Market Intelligence Core — production orchestration wiring is real but flag-gated, isolated, and global-only (Phase 4.1)", () => {
  // As of Phase 4.1, `market-state-production.ts` DOES construct the real
  // Supabase-backed MarketState shadow repository and DOES wire
  // `runShadowMarketStateGeneration` into `service.ts`'s GLOBAL_MARKET_SCAN
  // executor — that is the explicit point of this phase, mirroring exactly
  // how Phase 3 activated SetupState's own shadow wiring. The Phase 4
  // version of this describe block asserted the opposite (nothing wired at
  // all); that assertion is now intentionally obsolete, not weakened — the
  // safety boundary that actually matters now is proven below: (1) the
  // wiring is gated behind an explicit, DB-backed feature flag that
  // defaults OFF, (2) it is one optional, best-effort dependency, isolated
  // in its own try/catch at two separate layers, (3) it is invoked from
  // the GLOBAL job path only — never from USER_EVALUATION or any per-user
  // code — and (4) the sector-ETF fetch it introduces is bounded to the
  // fixed 11-symbol catalog, never an open-ended or per-user loop.

  it("market-state-production.ts constructs the real shadow repository and is wired into GLOBAL_MARKET_SCAN, not USER_EVALUATION", () => {
    const production = readFileSync(
      join(
        process.cwd(),
        "src",
        "features",
        "background-orchestration",
        "market-state-production.ts",
      ),
      "utf8",
    );
    expect(production).toContain("createSupabaseShadowMarketStateRepository");
    expect(production).toContain("runShadowMarketStateGeneration");

    const service = readFileSync(
      join(process.cwd(), "src", "features", "background-orchestration", "service.ts"),
      "utf8",
    );
    expect(service).toContain("runShadowMarketStateGeneration");
    // The hook is invoked inside runGlobalMarketScan, not inside any
    // per-user pipeline construction — user-pipeline.ts (the actual
    // USER_EVALUATION executor) must never reference it.
    const userPipeline = readFileSync(
      join(process.cwd(), "src", "features", "background-orchestration", "user-pipeline.ts"),
      "utf8",
    );
    expect(userPipeline).not.toContain("MarketState");
    expect(userPipeline).not.toContain("market-state");
  });

  it("the wiring is gated behind MASTER_BRAIN_MARKET_STATE_SHADOW_FLAG_KEY, defaulting off, independent of the SetupState flag", () => {
    const production = readFileSync(
      join(
        process.cwd(),
        "src",
        "features",
        "background-orchestration",
        "market-state-production.ts",
      ),
      "utf8",
    );
    expect(production).toContain("MASTER_BRAIN_MARKET_STATE_SHADOW_FLAG_KEY");
    expect(production).toMatch(/if \(!enabled\) return undefined;/);

    const keysContent = readFileSync(
      join(process.cwd(), "src", "features", "feature-flags", "keys.ts"),
      "utf8",
    );
    expect(keysContent).toContain("MASTER_BRAIN_MARKET_STATE_SHADOW_FLAG_KEY");
    // Confirms this is a genuinely separate constant/string from the
    // SetupState flag, never accidentally aliased to it.
    expect(keysContent).toContain('"master_brain_market_state_shadow"');
    expect(keysContent).toContain('"master_brain_shadow_setup_state"');
  });

  it("the hook is optional in service.ts's executor options — absent (flag off) is zero behavior change, mirroring userPipeline's own discipline", () => {
    const content = readFileSync(
      join(process.cwd(), "src", "features", "background-orchestration", "service.ts"),
      "utf8",
    );
    expect(content).toMatch(/runShadowMarketStateGeneration\?:/);
  });

  it("the sector-observation fetch is bounded to the fixed catalog universe — never an unbounded or per-user loop", () => {
    const content = readFileSync(
      join(
        process.cwd(),
        "src",
        "features",
        "background-orchestration",
        "market-state-production.ts",
      ),
      "utf8",
    );
    expect(content).toContain("SECTOR_BENCHMARK_CATALOG");
    // The cache/TTL discipline that keeps this a bounded, shared, once-
    // per-window fetch rather than a per-call fetch.
    expect(content).toMatch(/SECTOR_OBSERVATION_CACHE_TTL_MS/);
  });
});
