import { redirect } from "next/navigation";

/**
 * Navigation Migration V1 (Phase 8) — `/dashboard` is retired in favor of
 * `/today` (see `(app)/today/page.tsx`'s own doc comment, and
 * `e2e/production/today.spec.ts`'s "the retired /dashboard route redirects
 * to /today" test, which this makes true). The full old Dashboard
 * implementation this route used to render is superseded by Today +
 * Radar + Portfolio; this is a plain redirect, not a second copy of any of
 * their logic.
 */
export default function DashboardPage() {
  redirect("/today");
}
