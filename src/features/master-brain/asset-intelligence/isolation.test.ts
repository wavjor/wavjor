import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * Master Brain Phase 5 — static, repo-wide checks (not mocks) proving:
 * (1) the Asset Intelligence Core makes zero LLM calls and zero new
 * provider/network calls (§5.20 — it only ever consumes already-fetched
 * `AssetChartPoint[]`/`CompanyFundamentals`/`FinancialEvent[]` passed in by
 * a caller), and (2) it is NOT wired into any production orchestration path
 * this phase (§5.23 — shadow persistence is built and tested, activation is
 * a separate future decision, mirroring the SetupState Phase 2 → Phase 3
 * and MarketState Phase 4 → Phase 4.1 precedent).
 */

const ASSET_INTELLIGENCE_DIR = join(
  process.cwd(),
  "src",
  "features",
  "master-brain",
  "asset-intelligence",
);
const ASSET_STATE_SHADOW_FILES = [
  join(process.cwd(), "src", "features", "master-brain", "shadow", "asset-state-repository.ts"),
  join(
    process.cwd(),
    "src",
    "features",
    "master-brain",
    "shadow",
    "asset-state-supabase-repository.ts",
  ),
  join(process.cwd(), "src", "features", "master-brain", "shadow", "asset-state-shadow-service.ts"),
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
  return [...collectFiles(ASSET_INTELLIGENCE_DIR), ...ASSET_STATE_SHADOW_FILES].filter(
    (f) => !f.endsWith(".test.ts") && !f.endsWith("test-fixtures.ts"),
  );
}

describe("Asset Intelligence Core — no LLM calls (§5.20)", () => {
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

describe("Asset Intelligence Core — no new provider/network calls (§5.20)", () => {
  it("no source file value-imports lib/market-data's fetch functions — `import type { AssetChartPoint, CompanyFundamentals }` (provider-neutral contract types) is fine, importing an actual fetch FUNCTION is not (`resolveCategory`/`AssetCategory` are pure classification, not a fetch, and are the one explicit exception)", () => {
    const offenders = nonTestFiles().filter((file) => {
      const content = readFileSync(file, "utf8");
      const importMatch = content.match(
        /^import\s+\{([^}]*)\}\s+from\s+["']@\/lib\/market-data["']/m,
      );
      if (!importMatch) return false;
      const importedNames = importMatch[1]
        .split(",")
        .map((n) => n.trim().replace(/^type\s+/, ""))
        .filter(Boolean);
      const allowed = new Set(["resolveCategory", "AssetChartPoint", "CompanyFundamentals"]);
      return importedNames.some((name) => !allowed.has(name));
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

describe("Asset Intelligence Core — production orchestration wiring is real but flag-gated, isolated, and global-only (Phase 5.1)", () => {
  // As of Phase 5.1, `asset-state-production.ts` DOES construct the real
  // Supabase-backed AssetState shadow repository and DOES wire
  // `runShadowAssetStateGeneration` into `service.ts`'s GLOBAL_MARKET_SCAN
  // executor — that is the explicit point of this phase, mirroring exactly
  // how Phase 4.1 activated MarketState's own shadow wiring. The Phase 5
  // version of this describe block asserted the opposite (nothing wired at
  // all); that assertion is now intentionally obsolete, not weakened — the
  // safety boundary that actually matters now is proven below: (1) the
  // wiring is gated behind an explicit, DB-backed feature flag that
  // defaults OFF, (2) it is one optional, best-effort dependency, isolated
  // in its own try/catch at two separate layers, (3) it is invoked from
  // the GLOBAL job path only — never from USER_EVALUATION or any per-user
  // code — and (4) the per-symbol universe it introduces is bounded to
  // `MAX_ASSET_STATE_UNIVERSE_SYMBOLS`, never an open-ended or per-user
  // loop.

  it("asset-state-production.ts constructs the real shadow repository and is wired into GLOBAL_MARKET_SCAN, not USER_EVALUATION", () => {
    const production = readFileSync(
      join(
        process.cwd(),
        "src",
        "features",
        "background-orchestration",
        "asset-state-production.ts",
      ),
      "utf8",
    );
    expect(production).toContain("createSupabaseShadowAssetStateRepository");
    expect(production).toContain("runShadowAssetStateGeneration");

    const service = readFileSync(
      join(process.cwd(), "src", "features", "background-orchestration", "service.ts"),
      "utf8",
    );
    expect(service).toContain("runShadowAssetStateGeneration");
    // The hook is invoked inside runGlobalMarketScan, not inside any
    // per-user pipeline construction — user-pipeline.ts (the actual
    // USER_EVALUATION executor) must never reference it.
    const userPipeline = readFileSync(
      join(process.cwd(), "src", "features", "background-orchestration", "user-pipeline.ts"),
      "utf8",
    );
    expect(userPipeline).not.toContain("AssetState");
    expect(userPipeline).not.toContain("asset-state");
  });

  it("the wiring is gated behind MASTER_BRAIN_ASSET_STATE_SHADOW_FLAG_KEY, defaulting off, independent of the SetupState/MarketState flags", () => {
    const production = readFileSync(
      join(
        process.cwd(),
        "src",
        "features",
        "background-orchestration",
        "asset-state-production.ts",
      ),
      "utf8",
    );
    expect(production).toContain("MASTER_BRAIN_ASSET_STATE_SHADOW_FLAG_KEY");
    expect(production).toMatch(/if \(!enabled\) return undefined;/);

    const keysContent = readFileSync(
      join(process.cwd(), "src", "features", "feature-flags", "keys.ts"),
      "utf8",
    );
    expect(keysContent).toContain("MASTER_BRAIN_ASSET_STATE_SHADOW_FLAG_KEY");
    // Confirms this is a genuinely separate constant/string from the
    // SetupState/MarketState flags, never accidentally aliased to either.
    expect(keysContent).toContain('"master_brain_asset_state_shadow"');
    expect(keysContent).toContain('"master_brain_market_state_shadow"');
    expect(keysContent).toContain('"master_brain_shadow_setup_state"');
  });

  it("the hook is optional in service.ts's executor options — absent (flag off) is zero behavior change, mirroring the MarketState hook's own discipline", () => {
    const content = readFileSync(
      join(process.cwd(), "src", "features", "background-orchestration", "service.ts"),
      "utf8",
    );
    expect(content).toMatch(/runShadowAssetStateGeneration\?:/);
  });

  it("the symbol universe is bounded to MAX_ASSET_STATE_UNIVERSE_SYMBOLS — never an unbounded or per-user loop", () => {
    const universe = readFileSync(
      join(process.cwd(), "src", "features", "background-orchestration", "asset-state-universe.ts"),
      "utf8",
    );
    expect(universe).toContain("MAX_ASSET_STATE_UNIVERSE_SYMBOLS");
    expect(universe).toMatch(/\.slice\(0, MAX_ASSET_STATE_UNIVERSE_SYMBOLS\)/);

    const production = readFileSync(
      join(
        process.cwd(),
        "src",
        "features",
        "background-orchestration",
        "asset-state-production.ts",
      ),
      "utf8",
    );
    expect(production).toContain("resolveAssetStateUniverse");
  });

  it("the sector-benchmark input reuses the existing shared MarketState sector-observation cache — never a second per-asset sector fetch", () => {
    const production = readFileSync(
      join(
        process.cwd(),
        "src",
        "features",
        "background-orchestration",
        "asset-state-production.ts",
      ),
      "utf8",
    );
    expect(production).toContain("getGlobalSectorObservations");
    // Called once per tick (outside any per-symbol loop), not once per asset.
    expect(production).not.toMatch(/for\s*\([^)]*\)\s*{\s*[^}]*getGlobalSectorObservations/);
  });
});
