import { test, expect } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

/**
 * Authenticated Production UI Verification System — Settings/Alerts/Radar/
 * Reliability Master Pass. Verifies, against the real dedicated E2E
 * account:
 *   1. Language: explicit TR selection actually changes real rendered UI
 *      (Sidebar), survives a refresh, survives a fresh navigation, and is
 *      restored to EN afterward (never leaves the shared E2E account in a
 *      different language than it started).
 *   2. Smart Alerts: the real, backend-honored preference categories
 *      render (never the old dead `price`/`ai-signal`/`risk`/`news` labels
 *      this audit found were complete no-ops).
 *   3. Profile photo: a real upload control renders (never the old
 *      permanently-`disabled` "Coming soon" button).
 *
 * Read-only except for the language cookie/DB write this test itself makes
 * and immediately reverts — no position/alert/legal mutation, matching
 * every other spec in this suite.
 */
test.describe("Settings reliability (production, authenticated)", () => {
  test("language switch actually changes rendered UI and survives a refresh + fresh navigation", async ({
    page,
  }) => {
    const issues = attachConsoleGuard(page);

    await page.goto("/settings/profile");
    await expect(page).toHaveURL(/\/settings\/profile/);

    const languageSelect = page.getByRole("combobox").filter({ hasText: /English|Türkçe/ }).first();
    await expect(languageSelect).toBeVisible({ timeout: 15_000 });
    const startedInTurkish = (await languageSelect.textContent())?.includes("Türkçe") ?? false;

    async function selectLanguage(label: "English" | "Türkçe") {
      await languageSelect.click();
      await page.getByRole("option", { name: label, exact: true }).click();
      await expect(page.getByText(label === "Türkçe" ? "Dil güncellendi." : "Language updated.")).toBeVisible({
        timeout: 10_000,
      });
    }

    try {
      // --- Switch to Turkish: Sidebar must render real Turkish text.
      await selectLanguage("Türkçe");
      await expect(page.getByRole("link", { name: "Panel", exact: true })).toBeVisible({ timeout: 10_000 });
      await expect(page.getByRole("link", { name: "Portföy", exact: true })).toBeVisible();

      // --- Refresh: must remain Turkish (cookie persists across reload).
      await page.reload();
      await expect(page.getByRole("link", { name: "Panel", exact: true })).toBeVisible({ timeout: 10_000 });

      // --- Fresh navigation (simulates a new request): must remain Turkish.
      await page.goto("/dashboard");
      await expect(page.getByRole("link", { name: "Panel", exact: true })).toBeVisible({ timeout: 10_000 });

      // --- Switch back to English and confirm it actually flips back —
      // proves this isn't a one-way/stuck cookie.
      await page.goto("/settings/profile");
      await selectLanguage("English");
      await expect(page.getByRole("link", { name: "Dashboard", exact: true })).toBeVisible({ timeout: 10_000 });
    } finally {
      // Best-effort restore to whatever language this shared account
      // started in, so this spec never leaves side effects for the next run.
      if (startedInTurkish) {
        const current = page.getByRole("combobox").filter({ hasText: /English|Türkçe/ }).first();
        if ((await current.textContent())?.includes("English")) {
          await current.click().catch(() => {});
          await page
            .getByRole("option", { name: "Türkçe", exact: true })
            .click()
            .catch(() => {});
        }
      }
    }

    assertNoIssues(issues, "Language switch flow");
  });

  test("Smart Alert triggers show the real, backend-honored categories — never the old dead toggles", async ({
    page,
  }) => {
    const issues = attachConsoleGuard(page);

    await page.goto("/settings/security");
    await expect(page).toHaveURL(/\/settings\/security/);

    // The real, now-wired categories (Settings/Alerts/Radar/Reliability
    // Master Pass Part 3's fix) — `applyAlertPreferenceFilter()` actually
    // reads these keys.
    await expect(page.getByText("Position risk & recovery", { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("New & weakening opportunities", { exact: true })).toBeVisible();
    await expect(page.getByText("Thesis health changes", { exact: true })).toBeVisible();
    await expect(page.getByText("Critical alerts only", { exact: true })).toBeVisible();

    // The old, confirmed-dead labels must never reappear — regression
    // guard against silently reintroducing the same no-op bug.
    await expect(page.getByText("Price alerts", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Portfolio risk alerts", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Breaking news alerts", { exact: true })).toHaveCount(0);

    assertNoIssues(issues, "Smart Alert triggers render");
  });

  test("Profile photo shows a real, enabled upload control — never the old disabled 'Coming soon' button", async ({
    page,
  }) => {
    const issues = attachConsoleGuard(page);

    await page.goto("/settings/profile");
    await expect(page).toHaveURL(/\/settings\/profile/);

    const uploadButton = page.getByRole("button", { name: /Upload photo|Replace photo/ });
    await expect(uploadButton).toBeVisible({ timeout: 15_000 });
    await expect(uploadButton).toBeEnabled();
    await expect(page.getByText("Coming soon", { exact: true })).toHaveCount(0);

    assertNoIssues(issues, "Profile photo control render");
  });
});
