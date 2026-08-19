import { test, expect } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

/**
 * Authenticated Production UI Verification System — Radar candidate
 * tracking, on the dedicated E2E account only.
 *
 * Navigation Migration V1 (Phase 8) retired `/watchlist` in favor of
 * Radar's "Candidates" column (Radar Tracking Foundation, Phase 3 —
 * `watchlist_items` reused verbatim as Radar's own candidate store). The
 * old `watchlist-personal-radar.spec.ts` drove the dedicated `/watchlist`
 * page's own add/remove UI; this migrated version drives the same
 * underlying `watchlist_items` row through Radar's real UI instead — search
 * -> detail Sheet -> "Add to candidates" -> persists into the Candidates
 * column -> "Remove from candidates" restores fixture state. Runs
 * add+remove in the same test so the suite stays self-cleaning on every run.
 */
test.describe("Radar candidate tracking (production, authenticated)", () => {
  test("adding a symbol via search persists it into Candidates, and removing it restores fixture state", async ({
    page,
  }) => {
    const issues = attachConsoleGuard(page);
    const symbol = "MSFT";

    await page.goto("/radar");
    await expect(page).toHaveURL(/\/radar/);
    await page.waitForLoadState("networkidle");

    // Guard: never proceed if this symbol is already a candidate for some
    // other reason — this test must never assume a clean slate it didn't
    // itself create.
    const candidateRow = page.locator(`a[href*="/radar?symbol=${symbol}"]`).filter({
      hasText: symbol,
    });
    const alreadyPresent = await candidateRow.isVisible().catch(() => false);
    expect(
      alreadyPresent,
      `${symbol} was already a Radar candidate before this test ran — refusing to proceed`,
    ).toBe(false);

    // Search -> select -> the detail Sheet opens via the `?symbol=` URL.
    await page.getByText("Search any asset...").click();
    await page.getByPlaceholder("Search by symbol or name...").fill(symbol);
    const option = page.getByText(new RegExp(`^${symbol}\\b`)).first();
    await expect(option).toBeVisible({ timeout: 10_000 });
    await option.click();
    await expect(page).toHaveURL(new RegExp(`symbol=${symbol}`));

    const addButton = page.getByRole("button", { name: "Add to candidates" });
    await expect(addButton).toBeVisible({ timeout: 10_000 });
    await addButton.click();
    await expect(page.getByText(`${symbol} added to candidates`)).toBeVisible({ timeout: 10_000 });
    await page.keyboard.press("Escape");

    // Persistence: survives a fresh navigation, not just client-side store
    // state, and shows up specifically in the Candidates column.
    await page.goto("/radar");
    await expect(
      page.getByText("Candidates", { exact: true }).first(),
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.locator(`a[href*="/radar?symbol=${symbol}"]`).first()).toBeVisible({
      timeout: 10_000,
    });

    // Cleanup — restore fixture state regardless of what the assertions
    // above found.
    await page.locator(`a[href*="/radar?symbol=${symbol}"]`).first().click();
    const removeButton = page.getByRole("button", { name: "Remove from candidates" });
    await expect(removeButton).toBeVisible({ timeout: 10_000 });
    await removeButton.click();
    await expect(page.getByText(`${symbol} removed from candidates`)).toBeVisible({
      timeout: 10_000,
    });
    await page.keyboard.press("Escape");

    await page.goto("/radar");
    await expect(page.locator(`a[href*="/radar?symbol=${symbol}"]`)).toHaveCount(0);

    assertNoIssues(issues, "Radar candidate add/remove");
  });

  test("the retired /watchlist route redirects to /radar", async ({ page }) => {
    await page.goto("/watchlist");
    await expect(page).toHaveURL(/\/radar/);
  });
});
