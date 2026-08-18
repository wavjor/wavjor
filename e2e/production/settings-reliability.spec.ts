import path from "node:path";
import { test, expect } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

const TINY_AVATAR = path.join(__dirname, "..", "fixtures", "tiny-avatar.png");
const TINY_AVATAR_2 = path.join(__dirname, "..", "fixtures", "tiny-avatar-2.png");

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

    const languageSelect = page
      .getByRole("combobox")
      .filter({ hasText: /English|Türkçe/ })
      .first();
    await expect(languageSelect).toBeVisible({ timeout: 15_000 });
    const startedInTurkish = (await languageSelect.textContent())?.includes("Türkçe") ?? false;

    async function selectLanguage(label: "English" | "Türkçe") {
      await languageSelect.click();
      await page.getByRole("option", { name: label, exact: true }).click();
      await expect(
        page.getByText(label === "Türkçe" ? "Dil güncellendi." : "Language updated."),
      ).toBeVisible({
        timeout: 10_000,
      });
    }

    try {
      // --- Switch to Turkish: Sidebar must render real Turkish text.
      await selectLanguage("Türkçe");
      await expect(page.getByRole("link", { name: "Bugün", exact: true })).toBeVisible({
        timeout: 10_000,
      });
      await expect(page.getByRole("link", { name: "Portföy", exact: true })).toBeVisible();

      // --- Refresh: must remain Turkish (cookie persists across reload).
      await page.reload();
      await expect(page.getByRole("link", { name: "Bugün", exact: true })).toBeVisible({
        timeout: 10_000,
      });

      // --- Fresh navigation (simulates a new request): must remain Turkish.
      await page.goto("/today");
      await expect(page.getByRole("link", { name: "Bugün", exact: true })).toBeVisible({
        timeout: 10_000,
      });

      // --- Switch back to English and confirm it actually flips back —
      // proves this isn't a one-way/stuck cookie.
      await page.goto("/settings/profile");
      await selectLanguage("English");
      await expect(page.getByRole("link", { name: "Today", exact: true })).toBeVisible({
        timeout: 10_000,
      });
    } finally {
      // Best-effort restore to whatever language this shared account
      // started in, so this spec never leaves side effects for the next run.
      if (startedInTurkish) {
        const current = page
          .getByRole("combobox")
          .filter({ hasText: /English|Türkçe/ })
          .first();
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
    await expect(page.getByText("Position risk & recovery", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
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

  test("Profile photo: real upload, persists across refresh, replace, remove/fallback — on the dedicated E2E-owned account only", async ({
    page,
  }) => {
    const issues = attachConsoleGuard(page);

    await page.goto("/settings/profile");
    await expect(page).toHaveURL(/\/settings\/profile/);

    // Scoped to the `button` tag specifically: the hidden file input carries
    // a matching `aria-label` and Chromium exposes `input[type=file]` with
    // an implicit ARIA role of "button" too, so an unscoped `getByRole`
    // matches both elements (strict-mode violation) — this is a test-only
    // ambiguity, not a product issue.
    const uploadButton = page.locator("button", { hasText: /Upload photo|Replace photo/ });
    await expect(uploadButton).toBeVisible({ timeout: 15_000 });
    await expect(uploadButton).toBeEnabled();
    await expect(page.getByText("Coming soon", { exact: true })).toHaveCount(0);

    const fileInput = page.locator('input[type="file"]');

    // --- Upload a tiny, controlled, valid PNG fixture — this account
    // exists FOR this purpose (Test account strategy), same carve-out the
    // suite's own docs already grant for this account's own portfolio rows.
    await fileInput.setInputFiles(TINY_AVATAR);
    await expect(page.getByText("Photo updated.", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    const avatarImgAfterUpload = page.locator('img[alt=""]').first();
    await expect(avatarImgAfterUpload).toBeVisible();
    const srcAfterUpload = await avatarImgAfterUpload.getAttribute("src");
    expect(srcAfterUpload).toMatch(/\/storage\/v1\/object\/public\/avatars\//);

    // --- Refresh: the uploaded photo must persist (real DB write, not client-only state).
    await page.reload();
    const avatarImgAfterReload = page.locator('img[alt=""]').first();
    await expect(avatarImgAfterReload).toBeVisible({ timeout: 15_000 });
    expect(await avatarImgAfterReload.getAttribute("src")).toMatch(
      /\/storage\/v1\/object\/public\/avatars\//,
    );

    // --- Replace with a different fixture — the stored URL must change
    // (cache-busted), proving this is a real overwrite, not a no-op.
    await expect(page.locator("button", { hasText: "Replace photo" })).toBeVisible();
    await fileInput.setInputFiles(TINY_AVATAR_2);
    await expect(page.getByText("Photo updated.", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    const avatarImgAfterReplace = page.locator('img[alt=""]').first();
    await expect(avatarImgAfterReplace).toBeVisible();
    // Poll rather than a single-shot read: the toast and the <img src> DOM
    // update both come out of the same state update but aren't guaranteed
    // to commit in the same paint, so a same-tick read can catch the old
    // src mid-transition.
    await expect(async () => {
      expect(await avatarImgAfterReplace.getAttribute("src")).not.toBe(srcAfterUpload);
    }).toPass({ timeout: 5_000 });

    // --- Remove: falls back to initials (AvatarFallback), no broken image.
    await page.getByRole("button", { name: "Remove" }).click();
    await expect(page.getByText("Photo removed.", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator('img[alt=""]').first()).toHaveCount(0);
    await expect(page.locator("button", { hasText: "Upload photo" })).toBeVisible();

    // --- Refresh once more: removal must also be a real, persisted DB write.
    await page.reload();
    await expect(page.locator("button", { hasText: "Upload photo" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator('img[alt=""]').first()).toHaveCount(0);

    assertNoIssues(issues, "Profile photo upload/replace/remove flow");
  });
});
