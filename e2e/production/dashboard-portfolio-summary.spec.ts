import { test, expect } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

/**
 * Authenticated Production UI Verification System — Portfolio Page
 * Redesign Part 1 ("Dashboard Cleanup"). Verifies the Dashboard's portfolio
 * area now renders ONLY the concise summary + attention preview + link to
 * `/portfolio`, and that the deep Portfolio Intelligence sections (Health
 * badge/explanation as its own section, What Needs Attention, What's
 * Working/Hurting, Portfolio Structure, What Wavjor Is Watching) have been
 * fully removed from this page — they now live exclusively on `/portfolio`
 * (see `portfolio-intelligence-v2.spec.ts`).
 *
 * Tolerant of both "this account currently has holdings" and "it doesn't."
 */
test.describe("Dashboard Portfolio Summary (production, authenticated)", () => {
  test("shows only the concise summary + attention preview + Portfolio link — no deep intelligence", async ({
    page,
  }) => {
    const issues = attachConsoleGuard(page);

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/dashboard/);

    const noHoldings = page.getByText("No holdings yet");
    const summaryHeading = page.getByText("Portfolio Summary", { exact: true });
    await expect(noHoldings.or(summaryHeading).first()).toBeVisible({ timeout: 15_000 });

    // Deep intelligence must be absent regardless of holdings state — the
    // Dashboard never computes `composePortfolioIntelligenceV2` anymore, so
    // this is a structural guarantee, not just a rendering choice.
    await expect(page.getByText("What needs attention", { exact: true })).toHaveCount(0);
    await expect(page.getByText("What's working / what's hurting", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Portfolio structure", { exact: true })).toHaveCount(0);
    await expect(page.getByText("What Wavjor is watching", { exact: true })).toHaveCount(0);

    const hasHoldings = await summaryHeading.isVisible().catch(() => false);

    if (hasHoldings) {
      // Concise summary — all four canonical metrics + available cash.
      await expect(page.getByText("Total Wallet", { exact: true })).toBeVisible();
      await expect(page.getByText("Total Invested", { exact: true })).toBeVisible();
      await expect(page.getByText("Total P&L", { exact: true })).toBeVisible();
      await expect(page.getByText("Holdings", { exact: true }).first()).toBeVisible();
      await expect(page.getByText("Available to invest", { exact: true })).toBeVisible();

      // No standalone Portfolio Health badge/verdict on this page — that
      // now lives exclusively in Portfolio Overview on `/portfolio`.
      await expect(page.getByText(/^(Healthy|Watch|Needs Attention|High Risk)$/).first()).toHaveCount(0);

      // Compact attention-first (or largest-fallback) holdings preview.
      const attentionHeading = page.getByText("Holdings needing attention", { exact: true });
      const largestHeading = page.getByText("Largest holdings", { exact: true });
      await expect(attentionHeading.or(largestHeading).first()).toBeVisible();

      // A real, always-visible CTA link to the full Portfolio page.
      const portfolioLinks = page.getByRole("link", { name: /Open Portfolio/i });
      expect(await portfolioLinks.count()).toBeGreaterThan(0);

      await page.screenshot({ path: "test-results/screenshots/dashboard.png", fullPage: true });
    } else {
      await expect(noHoldings).toBeVisible();
      const emptyStateLink = page.getByRole("link", { name: "Open Portfolio" });
      await expect(emptyStateLink).toBeVisible();
    }

    assertNoIssues(issues, "Dashboard Portfolio Summary render");
  });
});
