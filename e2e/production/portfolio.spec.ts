import { test, expect } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

/** Authenticated Production UI Verification System — Portfolio smoke test. */
test.describe("Portfolio (production, authenticated)", () => {
  test("renders authenticated with no client-side errors", async ({ page }) => {
    const issues = attachConsoleGuard(page);

    await page.goto("/portfolio");
    await expect(page).toHaveURL(/\/portfolio/);
    await expect(page.getByRole("heading", { name: "Portfolio Tracker" })).toBeVisible();

    await page.screenshot({ path: "test-results/screenshots/portfolio.png", fullPage: true });

    assertNoIssues(issues, "Portfolio render");
  });
});
