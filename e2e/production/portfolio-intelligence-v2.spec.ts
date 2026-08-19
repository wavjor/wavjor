import { test, expect } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

/**
 * Authenticated Production UI Verification System — Portfolio.
 *
 * Finalization Blueprint Parity V1 rewrote `/portfolio` down to exactly the
 * approved 3 sections (Portfolio Summary, Money Settings, Positions) —
 * `portfolio.spec.ts` only proves the page doesn't crash; this spec asserts
 * the real content those 3 sections render, AND that the deep Portfolio
 * Intelligence V2 layout this page used to carry (Overview/Health, Needs
 * Attention, Portfolio Intelligence, the allocation chart, Portfolio
 * Assessment) is gone — a real, deliberate product simplification, not a
 * regression to silently tolerate creeping back.
 *
 * Tolerant of both "this account currently has holdings" and "it doesn't."
 */
test.describe("Portfolio (production, authenticated)", () => {
  test("Portfolio Summary, Money Settings, and Positions render real content — no deep intelligence", async ({
    page,
  }) => {
    const issues = attachConsoleGuard(page);

    await page.goto("/portfolio");
    await expect(page).toHaveURL(/\/portfolio/);
    await expect(page.getByRole("heading", { name: "Portfolio Tracker" })).toBeVisible();

    // Portfolio Summary + Money Settings — always present regardless of
    // holdings state (PortfolioMoneySummary renders unconditionally).
    await expect(page.getByText("Portfolio Summary", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Edit money settings", { exact: true })).toBeVisible();
    await expect(page.getByText("Total portfolio value", { exact: true })).toBeVisible();
    await expect(page.getByText("Deployable cash", { exact: true })).toBeVisible();

    // Deep Portfolio Intelligence V2 must never render on this page again —
    // it's `/portfolio`-summary-only now; the fuller breakdown, if it ever
    // gets a new home, belongs elsewhere.
    await expect(page.getByText("Portfolio Overview", { exact: true })).toHaveCount(0);
    await expect(page.getByText("What needs attention", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Portfolio Intelligence", { exact: true })).toHaveCount(0);
    await expect(page.getByText("What's working / what's hurting", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Portfolio structure", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Portfolio Assessment", { exact: true })).toHaveCount(0);

    const noHoldings = page.getByText("No holdings yet");
    const holdingsTable = page.getByRole("columnheader", { name: "Asset" });
    const hasHoldings = await holdingsTable.isVisible().catch(() => false);

    if (hasHoldings) {
      // Real Holdings/Positions table — column set unchanged by the
      // blueprint-parity pass (only the surrounding sections were removed).
      await expect(page.getByRole("columnheader", { name: "Asset" })).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "Position value" })).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "Allocation" })).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "Wavjor action" })).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "Thesis / health" })).toBeVisible();
      expect(await page.locator("table tbody tr").count()).toBeGreaterThan(0);

      await page.screenshot({ path: "test-results/screenshots/portfolio.png", fullPage: true });
    } else {
      await expect(noHoldings).toBeVisible();
    }

    assertNoIssues(issues, "Portfolio render");
  });
});
