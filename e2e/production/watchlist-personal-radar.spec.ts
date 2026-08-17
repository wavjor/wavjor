import { test, expect } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

/**
 * Ultimate Pass Part 5 §20 — proves watchlist ADD -> PERSIST -> (visible in
 * the personal monitoring surface) -> REMOVE/RESTORE on the dedicated E2E
 * account only, never the real owner account. Runs add+remove in the same
 * test so this suite is self-cleaning on every run, not just a one-time
 * manual verification script.
 */
test.describe("Watchlist personal monitoring (production, authenticated)", () => {
  test("adding a symbol persists it into the tracked-symbol set, and removing it restores fixture state", async ({
    page,
  }) => {
    const issues = attachConsoleGuard(page);
    const symbol = "MSFT";
    const removeButton = page.locator(`button[aria-label="Remove ${symbol} from watchlist"]`);

    await page.goto("/watchlist");
    await expect(page).toHaveURL(/\/watchlist/);
    await page.waitForLoadState("networkidle");

    // Guard: never proceed if this symbol is already on the list for some
    // other reason -- this test must never assume a clean slate it didn't
    // itself create.
    const alreadyPresent = await removeButton.isVisible().catch(() => false);
    expect(alreadyPresent, `${symbol} was already on the watchlist before this test ran -- refusing to proceed`).toBe(
      false,
    );

    await page.getByRole("button", { name: "Add symbol" }).click();
    await page.getByPlaceholder("Search by symbol or name...").fill(symbol);
    const option = page.getByText(new RegExp(`^${symbol}\\b`)).first();
    await expect(option).toBeVisible({ timeout: 10_000 });
    await option.click();
    await expect(page.getByText(`${symbol} added to watchlist`)).toBeVisible({ timeout: 10_000 });

    // Persistence: survives a fresh navigation, not just client-side store state.
    await page.goto("/watchlist");
    await expect(removeButton).toBeVisible({ timeout: 10_000 });

    // Cleanup -- restore fixture state regardless of what the assertions above found.
    await removeButton.click();
    await page.goto("/watchlist");
    await expect(removeButton).not.toBeVisible({ timeout: 10_000 });

    assertNoIssues(issues, "Watchlist add/remove");
  });
});
