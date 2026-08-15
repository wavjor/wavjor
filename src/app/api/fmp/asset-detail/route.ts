import { NextResponse } from "next/server";
import { getAssetDetail } from "@/lib/market-data";
import { requireProxySession } from "@/lib/api-auth";

/**
 * Client-side/external consumer of `getAssetDetail()`. The `/assets/[symbol]`
 * Server Component itself calls `getAssetDetail()` directly (no self-fetch —
 * same pattern as every other Server Component in this app), so this route
 * exists for callers that aren't a Server Component, not as the detail
 * page's own data path.
 *
 * Security V1 (Phase 17) — now session-gated (see `lib/api-auth.ts`); the
 * public shared-CDN `Cache-Control` this route used to set was dropped in
 * the same change, since caching a session-gated response `public` risks a
 * CDN serving it to an unauthenticated caller. `lib/market-data.ts`'s own
 * in-memory + Data Cache layers still cache the underlying FMP call.
 */
export const revalidate = 120;

export async function GET(request: Request) {
  const unauthorized = await requireProxySession();
  if (unauthorized) return unauthorized;

  const { searchParams } = new URL(request.url);
  const symbol = searchParams.get("symbol")?.trim();

  if (!symbol) {
    return NextResponse.json({ error: "Missing symbol" }, { status: 400 });
  }

  const detail = await getAssetDetail(symbol);
  if (!detail) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({ detail });
}
