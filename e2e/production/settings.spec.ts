import { test, expect } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

/**
 * Authenticated Production UI Verification System — Settings smoke test.
 * READ-ONLY: navigates and asserts the locale control is visible; never
 * submits the form or changes the account's real locale/timezone.
 */
test.describe("Settings (production, authenticated)", () => {
  test("settings hub and profile locale control render with no client-side errors", async ({
    page,
  }) => {
    const issues = attachConsoleGuard(page);

    await page.goto("/settings");
    await expect(page).toHaveURL(/\/settings/);
    await expect(page.getByRole("link", { name: "Profile" })).toBeVisible();

    await page.getByRole("link", { name: "Profile" }).click();
    await expect(page).toHaveURL(/\/settings\/profile/);
    await expect(page.getByLabel("Language")).toBeVisible();

    await page.screenshot({
      path: "test-results/screenshots/settings-profile.png",
      fullPage: true,
    });

    assertNoIssues(issues, "Settings render");
  });
});
