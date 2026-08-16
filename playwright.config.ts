import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

/**
 * Authenticated Production UI Verification System.
 *
 * This config deliberately has ONE real target: whatever `E2E_BASE_URL`
 * points at (production, by design — see docs/AUTHENTICATED_PRODUCTION_UI_VERIFICATION.md
 * for why this exists instead of only testing a local/staging build). There
 * is no `webServer` block here — this suite never spins up or depends on a
 * local dev server; it always talks to a real, already-deployed Wavjor.
 *
 * `workers: 1` / `fullyParallel: false` is intentional, not a performance
 * afterthought: every test in the `production` project shares ONE real,
 * dedicated E2E account's authenticated session (see `auth.setup.ts`).
 * Running specs concurrently against the same real account/session
 * invites flaky cross-test interference this suite has no reason to risk.
 */

const STORAGE_STATE = path.join(__dirname, "e2e/.auth/prod-user.json");

export default defineConfig({
  testDir: "./e2e",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL: process.env.E2E_BASE_URL,
    trace: "retain-on-failure",
    screenshot: { mode: "only-on-failure", fullPage: true },
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: "production",
      testDir: "./e2e/production",
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: STORAGE_STATE,
      },
    },
  ],
});
