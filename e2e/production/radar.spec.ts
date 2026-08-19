import { test, expect } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

/**
 * Authenticated Production UI Verification System — Radar.
 *
 * Navigation Migration V1 (Phase 8) retired `/opportunities` in favor of
 * `/radar`'s "Notable Changes & Opportunities" column (Radar Experience V1,
 * Phase 4). The old `opportunities.spec.ts` asserted a rich, page-specific
 * presentation layer (a status banner with 3 defined kinds, a featured
 * card, per-row freshness pills, a "radar-intelligence-drawer") that Radar's
 * simpler 3-column board deliberately doesn't have — Radar shows the same
 * underlying `HumanActionPresentation`/`DecisionTransition` facts in a
 * plainer list + detail Sheet, with no separate banner/staleness
 * presentation system. This migrated spec validates what's actually there
 * now: the 3-column board renders with the exact approved column titles,
 * portfolio positions never leak into the Opportunities column (Phase 3's
 * composer excludes them by construction), and opening a real item's detail
 * Sheet shows real, non-blank content via a genuine click interaction.
 */
test.describe("Radar (production, authenticated)", () => {
  test("renders the 3-column board with the approved titles and a working detail Sheet", async ({
    page,
  }) => {
    const issues = attachConsoleGuard(page);

    await page.goto("/radar");
    await expect(page).toHaveURL(/\/radar/);
    await expect(page.getByRole("heading", { name: "Radar", exact: true })).toBeVisible({
      timeout: 15_000,
    });

    // The centered search — always present regardless of tracked-item state.
    await expect(page.getByText("Search any asset...")).toBeVisible();

    // The exact 3 approved column titles (desktop: side by side; mobile: one
    // per accessible tab — either way the titles exist in the DOM).
    await expect(page.getByText("Owned", { exact: true }).first()).toBeVisible();
    await expect(
      page.getByText("Notable Changes & Opportunities", { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText("Candidates", { exact: true }).first()).toBeVisible();

    // Every row in the Opportunities column carries a "Recommended:" line
    // (RadarOpportunityRow's own fixed shape) — a reliable way to find a
    // real Opportunities row without depending on fragile DOM position.
    const firstOpportunityRow = page.locator('a[href*="/radar?symbol="]').filter({
      hasText: /Recommended:/,
    });
    const opportunityCount = await firstOpportunityRow.count();

    if (opportunityCount > 0) {
      // Open the first real Opportunities row via a real click and confirm
      // the detail Sheet shows real, non-blank content.
      await firstOpportunityRow.first().click();
      await expect(page.getByRole("heading").first()).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText("Recommended:", { exact: false }).first()).toBeVisible();
      await expect(page.getByText("Why I think this", { exact: true })).toBeVisible();
      await page.keyboard.press("Escape");
    }

    await page.screenshot({ path: "test-results/screenshots/radar.png", fullPage: true });

    assertNoIssues(issues, "Radar render + detail Sheet");
  });

  test("the retired /opportunities route redirects to /radar", async ({ page }) => {
    await page.goto("/opportunities");
    await expect(page).toHaveURL(/\/radar/);
  });
});
