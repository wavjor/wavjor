import { test, expect } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

/** Authenticated Production UI Verification System — Activity smoke test. */
test.describe("Activity (production, authenticated)", () => {
  test("timeline renders authenticated with no client-side errors", async ({ page }) => {
    const issues = attachConsoleGuard(page);

    await page.goto("/activity");
    await expect(page).toHaveURL(/\/activity/);
    await expect(page.getByRole("heading", { name: "Activity" })).toBeVisible();

    await page.screenshot({ path: "test-results/screenshots/activity.png", fullPage: true });

    assertNoIssues(issues, "Activity render");
  });
});
