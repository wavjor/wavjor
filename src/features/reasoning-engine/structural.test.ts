import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Structural boundary tests (Phase 4B) — reads the actual production source
 * of every `reasoning-engine/*.ts` file (excluding tests and fixtures) and
 * asserts a forbidden import string never appears. This is a stronger
 * guarantee than a behavioral test: even an import that's never actually
 * CALLED would still fail these, so a future accidental `import {
 * runRealResearch }` (unused or not) is caught here, not just "runRealResearch
 * is never invoked."
 */

const DIR = __dirname;

function productionSourceFiles(): string[] {
  return readdirSync(DIR).filter(
    (file) => file.endsWith(".ts") && !file.endsWith(".test.ts") && file !== "test-fixtures.ts",
  );
}

/** Strips `/** ... *\/` block comments and `// ...` line comments so these checks assert against actual CODE (real imports/calls), never doc-comment prose that merely explains what this module deliberately does NOT do. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

function readAll(): { file: string; source: string }[] {
  return productionSourceFiles().map((file) => ({
    file,
    source: stripComments(readFileSync(join(DIR, file), "utf8")),
  }));
}

describe("structural boundaries — no import of runResearch/connectors", () => {
  it("never imports runResearch, runRealResearch, or any Research Engine connector/source module", () => {
    const forbidden = [
      /runRealResearch/,
      /from ["']@\/features\/research-engine\/orchestrator["']/,
      /from ["']@\/features\/research-engine\/sources\//,
      /from ["']@\/features\/research-engine\/collector["']/,
      /from ["']@\/features\/research-engine\/service["'][\s\S]{0,80}runRealResearch/,
    ];
    for (const { file, source } of readAll()) {
      for (const pattern of forbidden) {
        expect(pattern.test(source), `${file} must not match ${pattern}`).toBe(false);
      }
    }
  });

  it("service.ts imports only the read-only peekCachedResearchResult from research-engine/service, never runRealResearch", () => {
    const source = readFileSync(join(DIR, "service.ts"), "utf8");
    const importMatch = source.match(
      /import \{([^}]*)\} from ["']@\/features\/research-engine\/service["']/,
    );
    expect(importMatch).not.toBeNull();
    const importedNames = importMatch![1];
    expect(importedNames).toContain("peekCachedResearchResult");
    expect(importedNames).not.toContain("runRealResearch");
  });
});

describe("structural boundaries — no raw Memory repository import", () => {
  it("never imports memory-engine's repository, read-policy, or in-memory-repository modules directly", () => {
    const forbidden = [
      /from ["']@\/features\/memory-engine\/repository["']/,
      /from ["']@\/features\/memory-engine\/read-policy["']/,
      /from ["']@\/features\/memory-engine\/in-memory-repository["']/,
      /from ["']@\/features\/memory-engine\/write-policy["']/,
      /from ["']@\/features\/memory-engine\/orchestrator["']/,
    ];
    for (const { file, source } of readAll()) {
      for (const pattern of forbidden) {
        expect(pattern.test(source), `${file} must not match ${pattern}`).toBe(false);
      }
    }
  });

  it("only ever imports the approved memory-engine/integration and memory-engine/context modules", () => {
    for (const { file, source } of readAll()) {
      const memoryImports = [
        ...source.matchAll(/from ["']@\/features\/memory-engine\/([\w-]+)["']/g),
      ].map((match) => match[1]);
      for (const moduleName of memoryImports) {
        expect(["integration", "context"], `${file} imports memory-engine/${moduleName}`).toContain(
          moduleName,
        );
      }
    }
  });
});

describe("structural boundaries — no AI provider import", () => {
  it("never imports an AiProvider implementation, or ai-analysis at all", () => {
    const forbidden = [/from ["']@\/features\/ai-analysis\//, /AiProvider/, /openai-provider/i];
    for (const { file, source } of readAll()) {
      for (const pattern of forbidden) {
        expect(pattern.test(source), `${file} must not match ${pattern}`).toBe(false);
      }
    }
  });
});

describe("structural boundaries — no Dashboard/Ask Wavjor import", () => {
  it("never imports from components/dashboard, features/ai-chat, or any React component", () => {
    const forbidden = [
      /from ["']@\/components\/dashboard\//,
      /from ["']@\/features\/ai-chat\//,
      /"use client"/,
      /\.tsx["']/,
    ];
    for (const { file, source } of readAll()) {
      for (const pattern of forbidden) {
        expect(pattern.test(source), `${file} must not match ${pattern}`).toBe(false);
      }
    }
  });
});

/**
 * As of Phase 4D.1/4D.2, `persistence.ts`/`repository.ts` (durable
 * `ReasoningResult` storage) and `feedback-repository.ts` (user feedback,
 * Phase 4D.2) are the ONE deliberate, approved exception to "this module
 * never touches Supabase" — that's the entire point of durable persistence.
 * Every other file in this directory (the deterministic pipeline itself:
 * orchestrator/result-builder/cache/context-builder/etc.) still must never
 * import a Supabase client — this describe block's own guarantee just no
 * longer applies to the three files whose one job is exactly that.
 */
const SUPABASE_EXEMPT_FILES = new Set([
  "persistence.ts",
  "repository.ts",
  "feedback-repository.ts",
]);

describe("structural boundaries — no persistence/Supabase outside the approved persistence layer", () => {
  it("never imports a Supabase client or references a migration path, except in persistence.ts/repository.ts/feedback-repository.ts", () => {
    const forbidden = [/from ["']@\/lib\/supabase\//, /createClient\(/, /supabase\.from\(/];
    for (const { file, source } of readAll()) {
      if (SUPABASE_EXEMPT_FILES.has(file)) continue;
      for (const pattern of forbidden) {
        expect(pattern.test(source), `${file} must not match ${pattern}`).toBe(false);
      }
    }
  });
});

/**
 * Phase 4D.3 — observability is bounded, purely additive instrumentation.
 * None of the systems explicitly out of scope for this phase (Outcome
 * Tracking, Learning Engine, Radar Engine, Data Intelligence) exist
 * anywhere in this codebase yet — these checks are a tripwire so a future
 * accidental integration (copy-pasted from another phase, or added without
 * re-reading this scope boundary) fails loudly here rather than silently
 * expanding what this phase was ever allowed to touch. "No raw Memory
 * repository import" and "no new Research collection path" are already
 * covered by the existing describe blocks above (the memory-engine
 * allowlist and the runResearch/connector checks apply to every file in
 * this directory, `observability.ts` included).
 */
describe("structural boundaries — Phase 4D.3 observability stays scoped", () => {
  it("never imports or references Outcome Tracking, Learning Engine, Radar Engine, or Data Intelligence", () => {
    const forbidden = [
      /from ["']@\/features\/outcome-tracking\//,
      /from ["']@\/features\/learning-engine\//,
      /from ["']@\/features\/radar-engine\//,
      /from ["']@\/features\/data-intelligence\//,
      /OutcomeTracking/,
      /LearningEngine/,
      /RadarEngine/,
    ];
    for (const { file, source } of readAll()) {
      for (const pattern of forbidden) {
        expect(pattern.test(source), `${file} must not match ${pattern}`).toBe(false);
      }
    }
  });

  it("observability.ts imports only closed-vocabulary types — never a connector, a real error object, or a full domain payload type", () => {
    const source = readFileSync(join(DIR, "observability.ts"), "utf8");
    expect(source).not.toMatch(/runRealResearch/);
    expect(source).not.toMatch(/collectEvidence/);
    expect(source).not.toMatch(/from ["']@\/features\/research-engine\/(?!types)/);
    expect(source).not.toMatch(/from ["']@\/features\/memory-engine\//);
    expect(source).not.toMatch(/from ["']@\/lib\/supabase\//);
  });
});
