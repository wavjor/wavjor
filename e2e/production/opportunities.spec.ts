import { test, expect } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

/**
 * Authenticated Production UI Verification System — Opportunities smoke
 * test. This page is the one this whole system exists to protect: real
 * production bugs here (the P0 `.length` crash, the misleading weekend
 * "Stale" badge) survived unit tests, health checks, and structural
 * inspection, and were only ever caught by a human looking at the real
 * authenticated page.
 */

const VALID_BANNER_KINDS = new Set(["SYSTEM_DELAYED", "STALE", "MARKET_CLOSED"]);
const STABILITY_PLACEHOLDER_REASON =
  "Nothing has changed meaningfully since the last check, so this stays the same for now.";

test.describe("Opportunities (production, authenticated)", () => {
  test("renders authenticated with a semantically valid status banner, no client-side crash", async ({
    page,
  }) => {
    const issues = attachConsoleGuard(page);

    await page.goto("/opportunities");
    await expect(page).toHaveURL(/\/opportunities/);

    // The E2E production account is explicitly enrolled in the
    // `market_intelligence_v2_discovery` rollout flag's `target_user_ids`
    // (see feature_flags row, fixed 2026-08-17 after discovering this exact
    // test had silently never exercised the real feed for the account's
    // entire history — it previously accepted "Opportunities is not
    // available yet" as a passing outcome, which is what a mis-configured
    // rollout flag actually produced in production). A degraded "couldn't
    // load" state is still an acceptable non-crash outcome, but the rollout
    // gate message is NOT — seeing it again means the flag regressed.
    const unavailable = page.getByText("Wavjor couldn't load Opportunities right now.");
    // The scope tabs (`OpportunityScopeTabs`) are plain server-rendered
    // links, always present once the real feed loads (status "OK") —
    // "Market Wide" is the least likely label to collide with anything else.
    const scopeTabsLoaded = page.getByRole("link", { name: "Market Wide", exact: true });

    await expect(unavailable.or(scopeTabsLoaded).first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByText("Opportunities is not available yet."),
      "the E2E account is enrolled in the rollout flag's target_user_ids — seeing the rollout gate again means the flag regressed",
    ).not.toBeVisible();

    if (await scopeTabsLoaded.isVisible().catch(() => false)) {
      // The real feed loaded — exercise the deeper semantics.
      const banner = page.getByTestId("opportunities-status-banner");
      if (await banner.isVisible().catch(() => false)) {
        const kind = await banner.getAttribute("data-banner-kind");
        expect(
          kind,
          "status banner must resolve to one of the three defined kinds, never an unlabeled ad-hoc state",
        ).not.toBeNull();
        expect(VALID_BANNER_KINDS.has(kind ?? "")).toBe(true);

        // The two states this system was specifically built to distinguish:
        // an ordinary closed weekend must never present as a red "Stale"
        // system warning, and a real degradation must never hide behind
        // the calm "market closed" framing.
        if (kind === "STALE") {
          await expect(banner).toHaveText(/Stale/i);
        }
        if (kind === "SYSTEM_DELAYED") {
          await expect(banner).toHaveText(/delayed|unavailable/i);
        }
      }

      const rows = page.getByTestId("opportunity-row");
      const featuredCard = page.getByTestId("opportunity-featured-card");
      const rowCount = await rows.count();
      const hasFeatured = await featuredCard.isVisible().catch(() => false);

      if (rowCount > 0 || hasFeatured) {
        // Open the first available item's detail drawer via a real click —
        // the exact same interaction a real user performs. `onOpenDetail`
        // is bound to the whole row for `opportunity-row`, but only to the
        // "Why Wavjor thinks this" link inside `opportunity-featured-card`
        // (opportunity-card.tsx) — clicking the featured card's outer
        // container does nothing.
        if (hasFeatured) {
          await featuredCard.getByRole("button", { name: /Why Wavjor thinks this/i }).click();
        } else {
          await rows.first().click();
        }

        const drawer = page.getByTestId("radar-intelligence-drawer");
        await expect(drawer).toBeVisible({ timeout: 10_000 });
        // The drawer always renders SOME "what happened" heading text — a
        // real fact, never a blank/crashed panel.
        await expect(drawer.getByRole("heading").first()).toBeVisible();

        await page.screenshot({
          path: "test-results/screenshots/opportunities-drawer.png",
          fullPage: true,
        });
      }

      // Forbidden semantic combination: a "Consider selling" item whose
      // ONLY visible reason is the stability-hold placeholder, presented as
      // if it were a fresh confirmation. The real, shipped fix (86257e9)
      // means new evaluations never produce this text at all — it can only
      // ever survive on a LEGACY, already-stale row. `OpportunityRow`
      // (its own doc comment: "SYMBOL, ACTION, SHORT REASON, CONFIDENCE,
      // FRESHNESS — never long thesis text... those live in the drawer")
      // still always renders a `FreshnessPill` next to the reason, so the
      // row itself must independently signal non-freshness (STALE/VERY_STALE)
      // whenever this placeholder is showing — never look freshly confirmed.
      const sellingRows = rows.filter({ hasText: "Consider selling" });
      const sellingRowCount = await sellingRows.count();
      for (let i = 0; i < sellingRowCount; i += 1) {
        const row = sellingRows.nth(i);
        const text = (await row.textContent()) ?? "";
        if (text.includes(STABILITY_PLACEHOLDER_REASON)) {
          expect(
            /\b(Stale|Very stale)\b/.test(text),
            `Row showing "Consider selling" + the stability placeholder reason must also show a Stale/Very stale freshness pill, never look freshly confirmed. Row text: ${text}`,
          ).toBe(true);

          // The drawer's own dedicated freshness badge carries the full,
          // honest explanation for this exact case — confirm it's there.
          await row.click();
          const drawer = page.getByTestId("radar-intelligence-drawer");
          await expect(drawer).toBeVisible();
          await expect(
            drawer.getByText(/hasn.t seen enough fresh activity to revalidate/i),
          ).toBeVisible();
          await page.keyboard.press("Escape");
        }
      }

      if (hasFeatured) {
        const featuredText = (await featuredCard.textContent()) ?? "";
        if (
          featuredText.includes("Consider selling") &&
          featuredText.includes(STABILITY_PLACEHOLDER_REASON)
        ) {
          // The featured card renders its own inline staleness caveat —
          // assert it's present, proving this is disclosed staleness, not
          // a fresh false confirmation.
          await expect(featuredCard).toContainText(
            /hasn.t seen enough fresh activity to revalidate/i,
          );
        }
      }
    }

    assertNoIssues(issues, "Opportunities render + interaction");
  });
});
