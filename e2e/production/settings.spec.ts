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
    // Each settings category card is one single `<Link>` wrapping both its
    // label and description text (see `app/(app)/settings/page.tsx`), so
    // the "Profile" card's accessible name is the full "Profile Your name,
    // language, and account deletion." string — `href` is the unambiguous
    // way to target it (a role/name match would need a prefix regex to
    // avoid colliding with "Investment Profile ...").
    const profileLink = page.locator('a[href="/settings/profile"]');
    await expect(profileLink).toBeVisible();

    await profileLink.click();
    await expect(page).toHaveURL(/\/settings\/profile/);
    await expect(page.getByLabel("Language")).toBeVisible();

    await page.screenshot({
      path: "test-results/screenshots/settings-profile.png",
      fullPage: true,
    });

    assertNoIssues(issues, "Settings render");
  });
});
