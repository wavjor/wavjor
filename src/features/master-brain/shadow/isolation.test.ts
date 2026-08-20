import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { CURRENT_MASTER_BRAIN_MODE, assertShadowMode } from "@/features/master-brain/shadow/mode";

/**
 * Master Brain — Shadow Isolation contract (§1.15). Static, repo-wide
 * checks (not mocks) that a live surface cannot accidentally read a
 * Master Brain shadow state as the current production decision, and that
 * Master Brain code itself never reaches into a live decision-tracking
 * read path or repository.
 */

const SRC_ROOT = join(process.cwd(), "src");

function collectFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      if (entry === "node_modules") continue;
      collectFiles(full, out);
    } else if (entry.endsWith(".ts") || entry.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

function fileImports(filePath: string, needle: string): boolean {
  const content = readFileSync(filePath, "utf8");
  return content.includes(needle);
}

describe("Shadow Isolation — live surfaces never import master-brain", () => {
  // `background-orchestration` is deliberately NOT in this list as of
  // Phase 2: `user-pipeline.ts` now carries an OPTIONAL, type-only
  // `runShadowSetupStateGeneration` dependency (§2.14) so the pipeline CAN
  // run a shadow step once a real implementation exists. That reference is
  // inert on its own — the real safety boundary is the describe block
  // below: the actual PRODUCTION dependency construction
  // (`persistence.ts`) must never populate it.
  const LIVE_SURFACE_DIRS = [
    join(SRC_ROOT, "app", "(app)", "today"),
    join(SRC_ROOT, "app", "(app)", "radar"),
    join(SRC_ROOT, "app", "(app)", "history"),
    join(SRC_ROOT, "components", "today"),
    join(SRC_ROOT, "components", "radar"),
    join(SRC_ROOT, "components", "history"),
    join(SRC_ROOT, "features", "radar-tracking"),
    join(SRC_ROOT, "features", "decision-tracking"),
  ];

  it.each(LIVE_SURFACE_DIRS)("%s contains no import of @/features/master-brain", (dir) => {
    let files: string[];
    try {
      files = collectFiles(dir);
    } catch {
      files = []; // directory genuinely absent is not this test's concern
    }
    const offenders = files.filter((file) => fileImports(file, "@/features/master-brain"));
    expect(offenders).toEqual([]);
  });
});

describe("Shadow Isolation — production orchestration wiring is real but flag-gated and best-effort (Phase 3 §3.5/§3.6/§3.7)", () => {
  // As of Phase 3, `persistence.ts` DOES construct the real Supabase-backed
  // shadow repository and DOES populate `runShadowSetupStateGeneration` —
  // that is the explicit point of this phase (§3.5). The Phase 2 version of
  // this test asserted the opposite (no real wiring at all); that assertion
  // is now intentionally obsolete, not weakened — the safety boundary this
  // phase actually needs proven is narrower and still fully enforced below:
  // (1) the wiring is gated behind an explicit, DB-backed feature flag that
  // defaults OFF, (2) it is one optional, best-effort dependency — never
  // unconditional, and (3) it is still never reachable from any live UI/read
  // path (see the isolation describe block above, unchanged).
  it("persistence.ts DOES construct the real shadow repository and populate the hook (Phase 3 activation)", () => {
    const content = readFileSync(
      join(SRC_ROOT, "features", "background-orchestration", "persistence.ts"),
      "utf8",
    );
    expect(content).toContain("@/features/master-brain/shadow/supabase-repository");
    expect(content).toContain("runShadowSetupStateGeneration");
  });

  it("persistence.ts gates shadow generation behind MASTER_BRAIN_SHADOW_SETUP_STATE_FLAG_KEY, defaulting off", () => {
    const content = readFileSync(
      join(SRC_ROOT, "features", "background-orchestration", "persistence.ts"),
      "utf8",
    );
    expect(content).toContain("MASTER_BRAIN_SHADOW_SETUP_STATE_FLAG_KEY");
    // The flag check must gate the hook — i.e. the hook resolver returns
    // `undefined` on the disabled path, never an unconditionally-populated
    // dependency.
    expect(content).toMatch(/if \(!enabled\) return undefined;/);
  });

  it("the flag key itself defaults to disabled — a missing feature_flags row evaluates to false (feature-flags/service.ts's own proven contract, not re-implemented here)", () => {
    const keysContent = readFileSync(
      join(SRC_ROOT, "features", "feature-flags", "keys.ts"),
      "utf8",
    );
    expect(keysContent).toContain("MASTER_BRAIN_SHADOW_SETUP_STATE_FLAG_KEY");
  });

  it("background-orchestration/service.ts's only master-brain references are the TYPE-only, OPTIONAL MarketState/AssetState shadow results (Phase 4.1/5.1) — never a broader coupling", () => {
    // Revised for Phase 4.1, extended for Phase 5.1: MarketState and
    // AssetState are both GLOBAL (not per-user) concerns, so their shadow
    // hooks are deliberately wired into the GLOBAL_MARKET_SCAN executor
    // here in service.ts, not into persistence.ts's per-user pipeline the
    // way SetupState's hook is. That is an intentional, narrower exception
    // to this file's original "service.ts never imports master-brain at
    // all" assertion — proven narrow below, not just asserted away.
    const content = readFileSync(
      join(SRC_ROOT, "features", "background-orchestration", "service.ts"),
      "utf8",
    );
    const masterBrainImportLines = content
      .split("\n")
      .filter((line) => line.includes("@/features/master-brain"));
    expect(masterBrainImportLines).toHaveLength(2);
    for (const line of masterBrainImportLines) {
      expect(line).toContain("import type");
      expect(line).not.toContain("shadow/supabase-repository");
      expect(line).not.toContain("setup-state-shadow-service");
    }
    expect(
      masterBrainImportLines.some((l) => l.includes("MarketStateShadowGenerationResult")),
    ).toBe(true);
    expect(masterBrainImportLines.some((l) => l.includes("ShadowAssetStateGenerationResult"))).toBe(
      true,
    );
    // Both dependencies are optional on the executor options, exactly like
    // `userPipeline` and the SetupState hook.
    expect(content).toMatch(/runShadowMarketStateGeneration\?:/);
    expect(content).toMatch(/runShadowAssetStateGeneration\?:/);
  });

  it("user-pipeline.ts's shadow hook is TYPE-only and OPTIONAL — omitting it is the real production behavior and is proven elsewhere (user-pipeline.test.ts) to change nothing", () => {
    const content = readFileSync(
      join(SRC_ROOT, "features", "background-orchestration", "user-pipeline.ts"),
      "utf8",
    );
    expect(content).toContain("runShadowSetupStateGeneration?(");
  });
});

describe("Shadow Isolation — master-brain never imports a live decision-tracking repository or UI", () => {
  it("no master-brain source file imports decision-tracking's repository/persistence (the live read path)", () => {
    const files = collectFiles(join(SRC_ROOT, "features", "master-brain")).filter(
      (file) => !file.endsWith(".test.ts"),
    );
    const offenders = files.filter(
      (file) =>
        fileImports(file, "@/features/decision-tracking/repository") ||
        fileImports(file, "@/features/decision-tracking/persistence") ||
        fileImports(file, "@/features/decision-tracking/dashboard-query"),
    );
    expect(offenders).toEqual([]);
  });

  it("no master-brain source file imports from src/app or src/components (no live UI dependency in either direction)", () => {
    const files = collectFiles(join(SRC_ROOT, "features", "master-brain")).filter(
      (file) => !file.endsWith(".test.ts"),
    );
    const offenders = files.filter(
      (file) => fileImports(file, "@/app/") || fileImports(file, "@/components/"),
    );
    expect(offenders).toEqual([]);
  });
});

describe("Shadow mode marker", () => {
  it("the current Master Brain mode is SHADOW, not LIVE", () => {
    expect(CURRENT_MASTER_BRAIN_MODE).toBe("SHADOW");
  });

  it("assertShadowMode accepts SHADOW", () => {
    expect(() => assertShadowMode("SHADOW")).not.toThrow();
  });

  it("assertShadowMode rejects anything else, including LIVE", () => {
    expect(() => assertShadowMode("LIVE")).toThrow(/refusing to construct/);
  });
});
