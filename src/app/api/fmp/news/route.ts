import { NextResponse } from "next/server";
import { searchNews } from "@/lib/news-data";
import { requireProxySession } from "@/lib/api-auth";

/**
 * Thin proxy over the (server-only) News Service — same shape as
 * `/api/fmp/popular` — so `NewsFilters` (client component) never imports
 * `lib/news-data.ts` directly and the FMP key never reaches the browser.
 */
export const revalidate = 150;

export async function GET(request: Request) {
  const unauthorized = await requireProxySession();
  if (unauthorized) return unauthorized;

  const { searchParams } = new URL(request.url);
  const symbols = (searchParams.get("symbols") ?? "")
    .split(",")
    .map((symbol) => symbol.trim())
    .filter(Boolean);
  const limitParam = Number(searchParams.get("limit"));
  const limit = Number.isFinite(limitParam) && limitParam > 0 ? limitParam : 20;

  const items = await searchNews({ symbols, limit });
  return NextResponse.json({ items });
}
