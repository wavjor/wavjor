import { NextResponse } from "next/server";
import { getPopularAssets, searchLiveAssets } from "@/lib/market-data";
import { requireProxySession } from "@/lib/api-auth";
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
 * caches (the actual quota protection); this route's `revalidate` is a
 * secondary, defensive layer on top of that — a Route Handler reading
 * `request.url` is dynamic by default, so Next's static ISR caching
 * wouldn't apply here on its own.
 *
 * Security V1 (Phase 17) — now session-gated (see `lib/api-auth.ts`); the
 * public shared-CDN `Cache-Control` this route used to set on the
 * category-browse response was dropped in the same change, since caching a
 * session-gated response `public` risks a CDN serving it to an
 * unauthenticated caller.
 */
export const revalidate = 300;

export async function GET(request: Request) {
  const unauthorized = await requireProxySession();
  if (unauthorized) return unauthorized;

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

  return NextResponse.json({ assets });
}
