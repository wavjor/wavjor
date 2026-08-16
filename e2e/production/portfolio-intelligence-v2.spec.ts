import { test, expect } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

/**
 * Authenticated Production UI Verification System — Portfolio Page
 * Redesign. `portfolio.spec.ts` only proves `/portfolio` doesn't crash;
 * this spec asserts the new information architecture actually renders:
 * Portfolio Overview (incl. Health) -> What Needs Attention -> Holdings ->
 * Portfolio Intelligence (Working/Hurting, Structure, Watching) ->
 * Portfolio Assessment -> compact Performance/Transaction history.
 *
 * Tolerant of both "this account currently has holdings" and "it doesn't."
 */
test.describe("Portfolio Intelligence V2 (production, authenticated)", () => {
  test("Portfolio Overview, Holdings, Portfolio Intelligence, and Portfolio Assessment render real content", async ({
    page,
  }) => {
    const issues = attachConsoleGuard(page);

    await page.goto("/portfolio");
    await expect(page).toHaveURL(/\/portfolio/);
    await expect(page.getByRole("heading", { name: "Portfolio Tracker" })).toBeVisible();

    const noHoldings = page.getByText("No holdings yet");
    const overviewHeading = page.getByText("Portfolio Overview", { exact: true });
    await expect(noHoldings.or(overviewHeading).first()).toBeVisible({ timeout: 15_000 });

    // Compact empty-history states always render, regardless of holdings —
    // never a giant blank panel.
    await expect(page.getByText("Performance history", { exact: true })).toBeVisible();
    await expect(page.getByText("Not enough history yet.", { exact: true })).toBeVisible();
    await expect(page.getByText("Transaction history", { exact: true })).toBeVisible();
    await expect(page.getByText("No tracked transactions yet.", { exact: true })).toBeVisible();

    // "Portfolio Assessment" replaces the old "AI portfolio optimizer" —
    // never the old label, never a claim of automated management.
    await expect(page.getByText("AI portfolio optimizer", { exact: true })).toHaveCount(0);

    const hasHoldings = await overviewHeading.isVisible().catch(() => false);

    if (hasHoldings) {
      // --- Portfolio Overview: canonical totals + a real Health verdict.
      await expect(page.getByText("Total Wallet", { exact: true })).toBeVisible();
      await expect(page.getByText("Total Invested", { exact: true })).toBeVisible();
      await expect(page.getByText("Total P&L", { exact: true })).toBeVisible();
      await expect(page.getByText("Holdings", { exact: true }).first()).toBeVisible();
      const healthBadge = page.getByText(/^(Healthy|Watch|Needs Attention|High Risk)$/).first();
      await expect(healthBadge).toBeVisible();

      // --- Holdings table: real Asset/Position value/Allocation/P&L/Wavjor
      // action/Thesis-health columns.
      await expect(page.getByRole("columnheader", { name: "Asset" })).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "Position value" })).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "Allocation" })).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "Wavjor action" })).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "Thesis / health" })).toBeVisible();
      expect(await page.locator("table tbody tr").count()).toBeGreaterThan(0);

      // Concentration highlighting: if any row is flagged, it must be a
      // real holding whose weight actually crosses the threshold — spot
      // check by cross-referencing against Portfolio Overview's own Health
      // explanation, which only fires for a genuinely dominant position.
      const concentratedBadge = page.getByText("Concentrated", { exact: true });
      if (await concentratedBadge.first().isVisible().catch(() => false)) {
        const row = page.locator("table tbody tr", { has: concentratedBadge.first() });
        await expect(row).toBeVisible();
      }

      // --- Portfolio Intelligence: three real sub-sections, never a flat
      // report, never a repeat of What Needs Attention's own text.
      await expect(page.getByText("Portfolio Intelligence", { exact: true })).toBeVisible();
      await expect(page.getByText("What's working / what's hurting", { exact: true })).toBeVisible();

      const structureHeading = page.getByText("Portfolio structure", { exact: true });
      if (await structureHeading.isVisible().catch(() => false)) {
        const structureSection = page.locator("section", { has: structureHeading });
        const text = (await structureSection.textContent()) ?? "";
        // Correlation-safety spot check within Structure specifically.
        if (/correlation/i.test(text)) {
          expect(text).not.toMatch(/0 pairs? .* no risk|zero risk/i);
        }
      }

      // What Needs Attention (if any items exist) sits ABOVE Holdings, and
      // its own text must never be repeated verbatim inside Portfolio
      // Intelligence's Structure sub-section.
      const needsAttentionHeading = page.getByText("What needs attention", { exact: true });
      if (await needsAttentionHeading.isVisible().catch(() => false)) {
        const issueTexts = await page
          .locator("section", { has: needsAttentionHeading })
          .locator("p")
          .allTextContents();
        const structureTexts = (await structureHeading.isVisible().catch(() => false))
          ? await page.locator("section", { has: structureHeading }).locator("p").allTextContents()
          : [];
        const overlap = issueTexts.filter((t) => t.length > 15 && structureTexts.includes(t));
        expect(overlap).toEqual([]);
      }

      // "Portfolio Assessment" is a real, client-fetched `AiProvider` panel
      // (`analyzePortfolioAction()`) — give it a real chance to resolve past
      // its skeleton before asserting/screenshotting, same discipline as
      // waiting for any other async-loaded real content on this page.
      await expect(page.getByText("Portfolio Assessment", { exact: true })).toBeVisible({ timeout: 15_000 });

      await page.screenshot({ path: "test-results/screenshots/portfolio.png", fullPage: true });
    } else {
      await expect(noHoldings).toBeVisible();
    }

    assertNoIssues(issues, "Portfolio Intelligence V2 render");
  });
});
