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

describe("Market Intelligence Core — not yet wired into production orchestration (this phase's own scope boundary)", () => {
  it("background-orchestration/persistence.ts does not reference market-intelligence or the MarketState shadow repository", () => {
    const content = readFileSync(
      join(process.cwd(), "src", "features", "background-orchestration", "persistence.ts"),
      "utf8",
    );
    expect(content).not.toContain("market-intelligence");
    expect(content).not.toContain("market-state-supabase-repository");
    expect(content).not.toContain("runShadowMarketStateGeneration");
  });

  it("background-orchestration/service.ts does not reference market-intelligence either", () => {
    const content = readFileSync(
      join(process.cwd(), "src", "features", "background-orchestration", "service.ts"),
      "utf8",
    );
    expect(content).not.toContain("market-intelligence");
  });

  it("no feature-flags key exists yet for a MarketState shadow rollout — activation is a deliberate future decision, not silently pre-wired", () => {
    const content = readFileSync(
      join(process.cwd(), "src", "features", "feature-flags", "keys.ts"),
      "utf8",
    );
    expect(content).not.toContain("MARKET_STATE");
  });
});
