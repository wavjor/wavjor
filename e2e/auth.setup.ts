import { test as setup, expect } from "@playwright/test";
import path from "node:path";

/**
 * Authenticated Production UI Verification System — the ONE place real
 * authentication happens. Runs once per suite invocation (the `setup`
 * project every `production` spec `dependencies` on), performs a REAL
 * login through the app's own `/login` form against the app's own
 * Supabase Auth — never a bypassed/injected session, never a mocked
 * client, never a service-role shortcut. RLS applies exactly as it would
 * for any real user, because this IS a real user.
 *
 * Refuses to run at all without every required env var — never falls back
 * to a default/placeholder credential. Never logs the credential values
 * themselves (only confirms presence/absence). See
 * docs/AUTHENTICATED_PRODUCTION_UI_VERIFICATION.md for the full contract.
 */

const STORAGE_STATE = path.join(__dirname, ".auth/prod-user.json");

setup("authenticate as the dedicated E2E production account", async ({ page }) => {
  const email = process.env.E2E_PROD_EMAIL;
  const password = process.env.E2E_PROD_PASSWORD;
  const baseUrl = process.env.E2E_BASE_URL;

  const missing = [
    !email && "E2E_PROD_EMAIL",
    !password && "E2E_PROD_PASSWORD",
    !baseUrl && "E2E_BASE_URL",
  ].filter((value): value is string => Boolean(value));

  if (missing.length > 0) {
    throw new Error(
      `[e2e/auth.setup] Refusing to run — missing required env var(s): ${missing.join(", ")}. ` +
        "Authenticated production E2E never falls back to a default/placeholder credential. " +
        "Set these from your own secrets manager / local shell before running `pnpm e2e:prod`. " +
        "See docs/AUTHENTICATED_PRODUCTION_UI_VERIFICATION.md.",
    );
  }

  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email!);
  await page.getByLabel("Password", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Log in" }).click();

  // A real, successful login redirects to /today (features/auth/actions.ts —
  // Navigation Migration V1 (Phase 8) moved this from /dashboard, which now
  // itself just redirects to /today). A wrong/expired credential instead
  // re-renders /login with an inline error — asserting the URL (not just "no
  // error text") fails loudly and specifically rather than silently
  // producing an unauthenticated storageState that every downstream spec
  // would then fail against for a confusing, indirect reason.
  await expect(page).toHaveURL(/\/today/, { timeout: 15_000 });

  await page.context().storageState({ path: STORAGE_STATE });
});
