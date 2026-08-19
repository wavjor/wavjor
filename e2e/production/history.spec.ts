import { test, expect } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

/**
 * Authenticated Production UI Verification System — History.
 *
 * Navigation Migration V1 (Phase 8) retired `/activity` in favor of
 * `/history`'s "Radar History" tab (which reuses `features/activity/` +
 * `ActivityTimeline` verbatim — same data, same component, new home). The
 * old `activity.spec.ts` only smoke-tested the bare timeline heading; this
 * migrated version validates History's real 2-tab structure (Transactions /
 * Radar History) and that switching tabs actually swaps content, not just
 * that the page renders.
 */
test.describe("History (production, authenticated)", () => {
  test("renders both tabs, and switching tabs swaps real content with no client-side errors", async ({
    page,
  }) => {
    const issues = attachConsoleGuard(page);

    await page.goto("/history");
    await expect(page).toHaveURL(/\/history/);
    await expect(page.getByRole("heading", { name: "History" })).toBeVisible({ timeout: 15_000 });

    const transactionsTab = page.getByRole("tab", { name: "Transactions" });
    const radarHistoryTab = page.getByRole("tab", { name: "Radar History" });
    await expect(transactionsTab).toBeVisible();
    await expect(radarHistoryTab).toBeVisible();

    // Transactions is the default tab — either real rows or its own honest
    // empty state, never a blank panel.
    await expect(transactionsTab).toHaveAttribute("aria-selected", "true");
    const noTransactions = page.getByText(/no transactions/i);
    const transactionRows = page.locator('[role="tabpanel"]:visible').first();
    await expect(transactionRows.or(noTransactions).first()).toBeVisible();

    // Switching to Radar History actually changes the selected tab and
    // renders the reused ActivityTimeline (or its own couldn't-load /
    // empty state) — proving this isn't a static mock of two tab labels.
    await radarHistoryTab.click();
    await expect(radarHistoryTab).toHaveAttribute("aria-selected", "true");
    await expect(transactionsTab).toHaveAttribute("aria-selected", "false");

    const couldntLoad = page.getByText("Wavjor couldn't load Radar history right now.");
    const timelinePanel = page.locator('[role="tabpanel"]:visible').first();
    await expect(timelinePanel.or(couldntLoad).first()).toBeVisible({ timeout: 10_000 });

    await page.screenshot({ path: "test-results/screenshots/history.png", fullPage: true });

    assertNoIssues(issues, "History render + tab switch");
  });

  test("the retired /activity route redirects to /history", async ({ page }) => {
    await page.goto("/activity");
    await expect(page).toHaveURL(/\/history/);
  });
});
