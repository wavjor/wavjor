import { test, expect } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

/**
 * Authenticated Production UI Verification System — Admin/Research.
 *
 * Deliberate design choice (task section D: "never weaken authorization
 * just to test it"): the dedicated E2E account is an ORDINARY, non-staff
 * account — it is never granted `admin`/`super_admin` (`requirePanelAdmin()`,
 * `lib/admin/guard.ts`). So the correct, expected outcome for THIS account
 * visiting `/admin/research` is a redirect back to `/dashboard` — that
 * redirect firing correctly IS the assertion this test makes; it's a real,
 * valuable security check (fail-closed authorization), not a skipped test.
 *
 * Testing the actual authorized admin view would require a SEPARATE,
 * deliberately-provisioned admin-scoped E2E account and its own env vars
 * (e.g. `E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD`) — not created by this pass;
 * granting elevated privileges to a test account is a distinct, deliberate
 * decision the docs flag for later, not something to default into here.
 */
test.describe("Admin/Research authorization (production, authenticated, non-staff account)", () => {
  test("a non-staff E2E account is correctly redirected away from /admin/research, never shown privileged content", async ({
    page,
  }) => {
    const issues = attachConsoleGuard(page);

    await page.goto("/admin/research");
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 10_000 });

    assertNoIssues(issues, "Admin/Research authorization redirect");
  });
});
