import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const REPO_ROOT = join(__dirname, "..", "..", "..");

/** Strips `/** ... *\/` block comments and `// ...` line comments so these checks assert against actual CODE, never doc-comment prose that merely explains what a module deliberately does NOT do (this file's own doc comments intentionally mention the forbidden identifiers by name). */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

function readSource(relativePath: string): string {
  return stripComments(readFileSync(join(REPO_ROOT, "src", relativePath), "utf8"));
}

/**
 * Phase 4C structural guarantee — the Dashboard's Reasoning product-
 * integration layer (the intelligence action that computes cache/status-only
 * availability, the Dashboard surface, `availability.ts`'s peek module, and
 * the panel's pure mapping helpers) must never import anything that could
 * start a reasoning run automatically, or reach past the Reasoning Engine's
 * own approved boundary (a connector, a raw research/memory repository, or
 * a new Supabase write this phase didn't ask for). `reasoning-panel.tsx`
 * itself is deliberately excluded from the "never imports
 * startReasoningForFindingAction" check — it legitimately calls that action,
 * but ONLY from the explicit "Reason about this" button click, never on
 * mount/open (see that file's own doc comment and the behavioral coverage in
 * `reasoning-panel-helpers.test.ts`).
 */
describe("Phase 4C structural boundaries — Dashboard never auto-runs Reasoning", () => {
  const NEVER_AUTO_RUN_FILES = [
    "features/intelligence-engine/actions.ts",
    "components/dashboard/intelligence-surface.tsx",
    "features/reasoning-engine/availability.ts",
    "components/dashboard/reasoning-panel-helpers.ts",
  ];

  it("never imports startReasoningForFindingAction or runReasoningForFinding — only ever a read-only peek", () => {
    for (const file of NEVER_AUTO_RUN_FILES) {
      const source = readSource(file);
      expect(source, `${file} must not import startReasoningForFindingAction`).not.toMatch(
        /startReasoningForFindingAction/,
      );
      expect(source, `${file} must not import runReasoningForFinding`).not.toMatch(
        /runReasoningForFinding/,
      );
    }
  });

  it("never imports a Research Engine connector/collector or runRealResearch", () => {
    for (const file of NEVER_AUTO_RUN_FILES) {
      const source = readSource(file);
      expect(source, `${file} must not reference runRealResearch`).not.toMatch(/runRealResearch/);
      expect(source, `${file} must not import a research source module`).not.toMatch(
        /from ["']@\/features\/research-engine\/sources\//,
      );
      expect(source, `${file} must not import the research collector`).not.toMatch(
        /from ["']@\/features\/research-engine\/collector["']/,
      );
    }
  });

  it("never imports a raw Memory repository/orchestrator module", () => {
    const forbidden =
      /from ["']@\/features\/memory-engine\/(repository|read-policy|write-policy|in-memory-repository|orchestrator)["']/;
    for (const file of NEVER_AUTO_RUN_FILES) {
      const source = readSource(file);
      expect(source, `${file} must not match ${forbidden}`).not.toMatch(forbidden);
    }
  });

  it("the pure Reasoning peek/helper modules never import a Supabase client or reference a migration path", () => {
    const supabaseOnlyFiles = [
      "features/reasoning-engine/availability.ts",
      "components/dashboard/reasoning-panel-helpers.ts",
    ];
    for (const file of supabaseOnlyFiles) {
      const source = readSource(file);
      expect(source, `${file} must not import a Supabase client`).not.toMatch(
        /from ["']@\/lib\/supabase\//,
      );
      expect(source, `${file} must not call createClient`).not.toMatch(/createClient\(/);
      expect(source, `${file} must not reference a migration path`).not.toMatch(
        /supabase\/migrations/,
      );
    }
  });

  it("ReasoningPanel only calls startReasoningForFindingAction inside its explicit button handler, never inside a useEffect", () => {
    const source = readSource("components/dashboard/reasoning-panel.tsx");
    // The read-only status check runs inside useEffect; the actual run only
    // ever happens inside `handleStartReasoning`, called from a Button's
    // onClick — never automatically on mount/open.
    const useEffectBlocks =
      source.match(/useEffect\(\(\) => \{[\s\S]*?\n {2}\}, \[[^\]]*\]\);/g) ?? [];
    for (const block of useEffectBlocks) {
      expect(block, "no useEffect may call startReasoningForFindingAction").not.toMatch(
        /startReasoningForFindingAction/,
      );
    }
    expect(source).toMatch(/onClick=\{handleStartReasoning\}/);
  });
});

/**
 * Phase 4D.2 structural guarantee — submitting feedback on an already-
 * displayed `ReasoningResult` must never rerun Reasoning/Research, and a
 * feedback write failure must never hide the result that's already on
 * screen. Both are structural invariants of `handleFeedback` itself, so
 * (matching this file's existing convention) they're asserted against the
 * function's own source rather than requiring a rendering test stack this
 * codebase doesn't use for `.tsx` files.
 */
describe("Phase 4D.2 structural boundaries — feedback is data-only, never a rerun trigger", () => {
  function extractHandleFeedback(source: string): string {
    const match = source.match(/async function handleFeedback\([^)]*\) \{[\s\S]*?\n {2}\}/);
    if (!match) throw new Error("handleFeedback function not found in reasoning-panel.tsx");
    return match[0];
  }

  it("handleFeedback never calls startReasoningForFindingAction, runReasoningForFinding, or runRealResearch", () => {
    const source = readSource("components/dashboard/reasoning-panel.tsx");
    const handler = extractHandleFeedback(source);
    expect(handler).not.toMatch(/startReasoningForFindingAction/);
    expect(handler).not.toMatch(/runReasoningForFinding/);
    expect(handler).not.toMatch(/runRealResearch/);
  });

  it("handleFeedback never calls setResult or setStatus — a write failure must leave the already-displayed result visible", () => {
    const source = readSource("components/dashboard/reasoning-panel.tsx");
    const handler = extractHandleFeedback(source);
    expect(handler).not.toMatch(/setResult\(/);
    expect(handler).not.toMatch(/setStatus\(/);
  });

  it("the feedback repository never queries reasoning_results — feedback cannot alter the authoritative ReasoningResult", () => {
    const source = readSource("features/reasoning-engine/feedback-repository.ts");
    expect(source).not.toMatch(/from\(["']reasoning_results["']\)/);
  });
});
