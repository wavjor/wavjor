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

describe("Asset Intelligence Core — not wired into any production orchestration path this phase (§5.23)", () => {
  it("background-orchestration never references the asset-intelligence engine or its shadow repository", () => {
    const orchestrationDir = join(process.cwd(), "src", "features", "background-orchestration");
    const offenders = collectFiles(orchestrationDir).filter((file) => {
      const content = readFileSync(file, "utf8");
      return (
        content.includes("asset-intelligence") ||
        content.includes("buildAssetState") ||
        content.includes("runShadowAssetStateGeneration") ||
        content.includes("ShadowAssetStateRepository")
      );
    });
    expect(offenders).toEqual([]);
  });

  it("no live UI page or server action imports the asset-intelligence engine or its shadow repository", () => {
    const appDir = join(process.cwd(), "src", "app");
    const offenders = collectFiles(appDir).filter((file) => {
      const content = readFileSync(file, "utf8");
      return content.includes("asset-intelligence") || content.includes("buildAssetState");
    });
    expect(offenders).toEqual([]);
  });
});
