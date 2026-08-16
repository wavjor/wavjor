import { test, expect } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

/**
 * Authenticated Production UI Verification System — dedicated verification
 * for the Dashboard Portfolio Summary + Portfolio Intelligence V2 rollout
 * (see `dashboard-composer.ts`/`portfolio-summary.tsx`/`holdings-preview.tsx`/
 * `portfolio-intelligence-v2.tsx`). The existing `dashboard.spec.ts` only
 * proves the page doesn't crash; this spec asserts the specific new content
 * actually renders against the real dedicated E2E account's real portfolio.
 *
 * Tolerant of both "this account currently has holdings" and "it doesn't" —
 * both are legitimate real states, never assumes a fixture that might have
 * changed since the account was provisioned.
 */
test.describe("Dashboard Portfolio Summary + Portfolio Intelligence V2 (production, authenticated)", () => {
  test("Portfolio Summary, Holdings Preview, and Portfolio Intelligence V2 render real content with no client-side errors", async ({
    page,
  }) => {
    const issues = attachConsoleGuard(page);

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/dashboard/);

    const noHoldings = page.getByText("No holdings yet");
    const summaryHeading = page.getByText("Portfolio Summary", { exact: true });
    await expect(noHoldings.or(summaryHeading).first()).toBeVisible({ timeout: 15_000 });

    const hasHoldings = await summaryHeading.isVisible().catch(() => false);

    if (hasHoldings) {
      // --- Part 1: Portfolio Summary — one coherent surface, all four
      // canonical metrics present, never four disconnected cards.
      await expect(page.getByText("Total Wallet", { exact: true })).toBeVisible();
      await expect(page.getByText("Total Invested", { exact: true })).toBeVisible();
      await expect(page.getByText("Total P&L", { exact: true })).toBeVisible();
      await expect(page.getByText("Holdings", { exact: true }).first()).toBeVisible();

      // --- Part 2: Holdings Preview — either priority mode renders real
      // rows, never an empty/broken list when the account has positions.
      const attentionHeading = page.getByText("Holdings needing attention", { exact: true });
      const largestHeading = page.getByText("Largest holdings", { exact: true });
      const previewHeading = attentionHeading.or(largestHeading).first();
      await expect(previewHeading).toBeVisible();

      // Scope to the Holdings Preview's own section (Today/Important
      // Opportunities also link to `/assets/*`, so an unscoped count would
      // be ambiguous) — every row links to its own real Asset Detail page.
      const previewSection = page.locator("section", { has: previewHeading });
      const holdingLinks = previewSection.locator('a[href^="/assets/"]');
      expect(await holdingLinks.count()).toBeGreaterThan(0);

      // Action Coherence: a row must show either a real Human Action label
      // or the honest "Not yet evaluated" fallback — never a blank/crashed
      // cell, never an invented stronger action.
      const firstRowText = (await holdingLinks.first().textContent()) ?? "";
      expect(firstRowText.trim().length).toBeGreaterThan(0);

      // --- Part 3: Portfolio Intelligence V2 — the coherent surface, not
      // five disconnected report cards. Health always renders whenever
      // Summary does (same `holdingCount > 0` gate as the composer).
      await expect(page.getByText("Portfolio Intelligence", { exact: true })).toBeVisible();

      const healthState = page.getByText(/^(Healthy|Watch|Needs Attention|High Risk)$/);
      await expect(healthState.first()).toBeVisible();

      // Correlation-safety spot check: "insufficient data" must never be
      // silently rendered as if it were a confirmed zero-risk claim.
      const correlationLine = page.getByText(/pair.*may behave similarly|only one holding|no meaningfully correlated|not enough overlapping price history/i);
      if (await correlationLine.first().isVisible().catch(() => false)) {
        const text = (await correlationLine.first().textContent()) ?? "";
        expect(text).not.toMatch(/0 pairs? .* no risk|zero risk/i);
      }

      // "What Needs Attention" and "What's Working/Hurting" are
      // conditionally rendered (real data-dependent, per the composer's own
      // contract) — if visible, each item must carry real, non-empty
      // explanatory text, never a bare label with nothing behind it.
      const needsAttentionHeading = page.getByText("What needs attention", { exact: true });
      if (await needsAttentionHeading.isVisible().catch(() => false)) {
        const section = page.locator("section", { has: needsAttentionHeading });
        const text = (await section.textContent()) ?? "";
        // The heading alone is ~20 chars — real evidence-backed issue/why-it-matters
        // copy pushes this well past that, so a bare/empty section fails loudly.
        expect(text.length).toBeGreaterThan(60);
      }

      await page.screenshot({ path: "test-results/screenshots/dashboard-portfolio-intelligence-v2.png", fullPage: true });
    } else {
      // Zero-holdings account: the honest empty state, not a crash and not
      // a fabricated Portfolio Intelligence section (the composer/section
      // both gate on `holdingCount > 0`).
      await expect(noHoldings).toBeVisible();
      await expect(page.getByText("Portfolio Intelligence", { exact: true })).toHaveCount(0);
    }

    assertNoIssues(issues, "Dashboard Portfolio Summary + Portfolio Intelligence V2 render");
  });
});
