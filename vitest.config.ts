import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * Minimal Vitest config — this project had no test infrastructure before
 * Phase 5; Vitest was added specifically to test the Ask Wavjor AI pipeline
 * (deterministic provider, response validation, the OpenAI provider's
 * request/response handling) without introducing a heavier framework.
 *
 * Two aliases matter beyond the normal `@/*` path mapping (mirrored from
 * `tsconfig.json`): several server-only modules under test
 * (`lib/openai-client.ts`, `features/ai-analysis/service.ts`,
 * `lib/market-data.ts`) start with `import "server-only"`, which — outside
 * Next.js's bundler-specific "react-server" export condition — resolves to
 * a version of the `server-only` package that unconditionally throws. It's
 * aliased here to an empty stub (`test/stubs/server-only.ts`) purely so
 * these modules can be imported under plain Node/Vitest; this has no effect
 * on the real Next.js build, which still enforces the real guard via its
 * own bundler condition.
 */
export default defineConfig({
  test: {
    environment: "node",
    setupFiles: ["./vitest.setup.ts"],
    // Authenticated Production UI Verification System — `e2e/**/*.spec.ts`
    // are real Playwright specs (`playwright.config.ts` runs them), not
    // Vitest tests; Vitest's own default include glob would otherwise try
    // to import and run them too, which fails immediately (Playwright's
    // `test.describe()` requires its own test runner context).
    exclude: ["**/node_modules/**", "**/dist/**", "e2e/**"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "server-only": path.resolve(__dirname, "./test/stubs/server-only.ts"),
    },
  },
});
