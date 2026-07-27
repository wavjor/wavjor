import { NextResponse } from "next/server";
import { getAssetDetail } from "@/lib/market-data";

/**
 * Client-side/external consumer of `getAssetDetail()`. The `/assets/[symbol]`
 * Server Component itself calls `getAssetDetail()` directly (no self-fetch —
 * same pattern as every other Server Component in this app), so this route
 * exists for callers that aren't a Server Component, not as the detail
 * page's own data path.
 */
export const revalidate = 120;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const symbol = searchParams.get("symbol")?.trim();

  if (!symbol) {
    return NextResponse.json({ error: "Missing symbol" }, { status: 400 });
  }

  const detail = await getAssetDetail(symbol);
  if (!detail) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json(
    { detail },
    { headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=60" } },
  );
}
