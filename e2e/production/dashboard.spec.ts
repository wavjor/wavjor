import { test, expect } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

/**
 * Authenticated Production UI Verification System — Dashboard smoke test.
 * Real authenticated render against production; see `auth.setup.ts` for
 * how the session used here was established.
 */
test.describe("Dashboard (production, authenticated)", () => {
  test("renders for the real authenticated E2E account with no client-side errors", async ({
    page,
  }) => {
    const issues = attachConsoleGuard(page);

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/dashboard/);

    // Core, stable-by-design chrome that renders regardless of the
    // account's specific holdings/activity — the app's own persistent nav,
    // not a page-specific implementation detail that would make this test
    // brittle to redesigns.
    await expect(
      page.getByRole("link", { name: "Opportunities", exact: true }).first(),
    ).toBeVisible();

    // At least one real heading renders (the page produced actual content,
    // not a blank/crashed shell) — deliberately not asserting exact
    // greeting text, which is time-of-day/name dependent.
    await expect(page.getByRole("heading").first()).toBeVisible();

    await page.screenshot({ path: "test-results/screenshots/dashboard.png", fullPage: true });

    assertNoIssues(issues, "Dashboard render");
  });
});
