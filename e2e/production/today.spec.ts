import { test, expect } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

/**
 * Authenticated Production UI Verification System — Today.
 *
 * Navigation Migration V1 (Phase 8) retired `/dashboard` in favor of
 * `/today`; the old `dashboard.spec.ts` (bare render smoke test) and
 * `dashboard-portfolio-summary.spec.ts` (proved the Dashboard's portfolio
 * area stayed concise, with deep intelligence living only on `/portfolio`)
 * are merged and rewritten here against Today's real structure: the
 * greeting, the integrated money metrics, and the dynamic non-clickable
 * Radar message. Deep Portfolio Intelligence assertions now belong to
 * `portfolio-intelligence-v2.spec.ts` exclusively — Today never computed
 * that layer even under its old Dashboard identity.
 */
test.describe("Today (production, authenticated)", () => {
  test("renders the greeting, integrated money metrics, and Today's Plan with no deep portfolio intelligence", async ({
    page,
  }) => {
    const issues = attachConsoleGuard(page);

    await page.goto("/today");
    await expect(page).toHaveURL(/\/today/);

    // The greeting — real, time-of-day dependent text, so only the fixed
    // trailing phrase is asserted, never the exact hour-based salutation.
    await expect(page.getByText(/here's what I've prepared for you today\./)).toBeVisible({
      timeout: 15_000,
    });

    // Compact, integrated money metrics — no separate KPI-card grid.
    await expect(page.getByText("Total money", { exact: true })).toBeVisible();
    await expect(page.getByText("Deployable cash", { exact: true })).toBeVisible();
    await expect(page.getByText("Today's P&L", { exact: true })).toBeVisible();
    await expect(page.getByText("Total P&L", { exact: true })).toBeVisible();

    // Today's Plan — the two ranked lists, max 3 each by design.
    await expect(page.getByText("Your Portfolio Plan", { exact: true })).toBeVisible();
    await expect(page.getByText("Candidates worth a look", { exact: true })).toBeVisible();

    // The Radar message is a single non-clickable sentence — never a
    // technical "Radar Active" status or a scan count.
    await expect(page.getByText(/Radar Active/i)).toHaveCount(0);
    await expect(page.getByText(/\d+\s+scans?\b/i)).toHaveCount(0);

    // Deep Portfolio Intelligence never renders here — it's `/portfolio`-only.
    await expect(page.getByText("What needs attention", { exact: true })).toHaveCount(0);
    await expect(page.getByText("What's working / what's hurting", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Portfolio structure", { exact: true })).toHaveCount(0);

    // The new primary nav renders, current-page state included.
    await expect(page.getByRole("link", { name: "Today", exact: true }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Radar", exact: true }).first()).toBeVisible();

    await page.screenshot({ path: "test-results/screenshots/today.png", fullPage: true });

    assertNoIssues(issues, "Today render");
  });

  test("the retired /dashboard route redirects to /today", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/today/);
  });
});
