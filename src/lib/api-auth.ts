import "server-only";
import { NextResponse } from "next/server";
import { resolveSession } from "@/lib/session";

/**
 * Security V1 (Phase 17) — every `/api/fmp/*` and `/api/market-data*` route
 * is a thin proxy over the Market Data / News Service, both of which spend
 * the app's shared, quota-limited FMP allowance (`fmp_daily_usage`, visible
 * on `/admin`). None of these routes checked for a session before this
 * phase — reachable directly (not through a page, which middleware already
 * gates) by anyone on the internet, letting an unauthenticated caller
 * exhaust the whole app's daily quota for every real user. Every page that
 * legitimately calls these routes is already behind `(app)/*`'s auth gate,
 * so requiring a session here changes nothing for real usage — it only
 * closes the direct-hit abuse path.
 *
 * Returns a 401 `NextResponse` to return immediately, or `null` to proceed.
 */
export async function requireProxySession(): Promise<NextResponse | null> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  return null;
}
