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
  const LIVE_SURFACE_DIRS = [
    join(SRC_ROOT, "app", "(app)", "today"),
    join(SRC_ROOT, "app", "(app)", "radar"),
    join(SRC_ROOT, "app", "(app)", "history"),
    join(SRC_ROOT, "components", "today"),
    join(SRC_ROOT, "components", "radar"),
    join(SRC_ROOT, "components", "history"),
    join(SRC_ROOT, "features", "radar-tracking"),
    join(SRC_ROOT, "features", "decision-tracking"),
    join(SRC_ROOT, "features", "background-orchestration"),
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
