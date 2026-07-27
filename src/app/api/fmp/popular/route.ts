import { NextResponse } from "next/server";
import { getPopularAssets, searchLiveAssets } from "@/lib/market-data";
import type { AssetCategory } from "@/lib/mock-assets-data";

const VALID_CATEGORIES: (AssetCategory | "all")[] = [
  "all",
  "us-stock",
  "bist",
  "crypto",
  "etf",
  "commodity",
];

/**
 * Powers the Asset Explorer — both its category pills and its search bar.
 * `?query=` takes priority: when present, results come from
 * `searchLiveAssets()` (a live FMP symbol search, not a filter over
 * whatever category page is already loaded), so the table can find a
 * result outside the current category pill. Without `?query=`, falls back
 * to the original category-browse behavior via `getPopularAssets()`.
 * `getPopularAssets()`/`searchLiveAssets()` hold their own in-memory
 * caches (the actual quota protection); this route's `revalidate`/
 * `Cache-Control` are a secondary, defensive layer on top of that — a
 * Route Handler reading `request.url` is dynamic by default, so Next's
 * static ISR caching wouldn't apply here on its own. Search responses skip
 * the `Cache-Control` header since query strings are unbounded/per-user.
 */
export const revalidate = 300;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("query")?.trim();

  if (query) {
    const assets = await searchLiveAssets(query);
    return NextResponse.json({ assets });
  }

  const categoryParam = searchParams.get("category") ?? "all";
  const category = (VALID_CATEGORIES as string[]).includes(categoryParam)
    ? (categoryParam as AssetCategory | "all")
    : "all";

  const assets = await getPopularAssets(category);

  return NextResponse.json(
    { assets },
    { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=60" } },
  );
}
