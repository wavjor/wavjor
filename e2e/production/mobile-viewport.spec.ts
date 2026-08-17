import { test, expect } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

/**
 * Authenticated Production UI Verification System — Mobile viewport sweep.
 * iPhone SE/13 mini width (375px) — a real, still-common narrow viewport,
 * and the worst case for horizontal overflow among current-generation
 * phones. Fails on the two concrete, general-purpose mobile defects that
 * matter regardless of a given page's specific content: the page forcing
 * itself wider than the viewport (a global CSS/layout bug, not a per-page
 * one), and the bottom nav — present on every authenticated route — being
 * absent or broken.
 */
test.use({ viewport: { width: 375, height: 812 } });

const ROUTES = [
  "/dashboard",
  "/opportunities",
  "/portfolio",
  "/activity",
  "/assets",
  "/watchlist",
  "/news",
  "/alerts",
  "/settings",
  "/settings/profile",
  "/settings/security",
  "/settings/investment-profile",
  "/ai-analysis",
];

test.describe("Mobile viewport (375px) — production, authenticated", () => {
  for (const route of ROUTES) {
    test(`${route} has no horizontal overflow and a working bottom nav`, async ({ page }) => {
      const issues = attachConsoleGuard(page);

      await page.goto(route, { waitUntil: "load", timeout: 20_000 });
      await page.waitForTimeout(1200);

      const overflow = await page.evaluate(() => {
        const doc = document.documentElement;
        return { scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth };
      });
      // 2px tolerance for sub-pixel rounding, same bar a real user's swipe-to-scroll would notice.
      expect(
        overflow.scrollWidth,
        `${route}: page forces horizontal scroll (scrollWidth=${overflow.scrollWidth} > clientWidth=${overflow.clientWidth})`,
      ).toBeLessThanOrEqual(overflow.clientWidth + 2);

      // The bottom nav is present on every authenticated route (app-sidebar.tsx's
      // mobile counterpart) — its absence or a broken tap target here would
      // silently strand every mobile user one level below "the app doesn't work."
      const dashboardLink = page.getByRole("link", { name: "Dashboard", exact: true });
      await expect(dashboardLink).toBeVisible();
      const box = await dashboardLink.boundingBox();
      expect(box, `${route}: bottom nav "Dashboard" link has no bounding box`).not.toBeNull();
      if (box) {
        // WCAG 2.5.5-style minimum: a tap target should be at least ~24px in
        // its smaller dimension, or it's a real usability defect on a touch
        // screen, not a nitpick.
        expect(box.height, `${route}: bottom nav tap target too short (${box.height}px)`).toBeGreaterThanOrEqual(24);
      }

      assertNoIssues(issues, `Mobile viewport: ${route}`);
    });
  }
});
