import { NextResponse } from "next/server";
import { getQuotes } from "@/lib/market-data";
import { requireProxySession } from "@/lib/api-auth";

/**
 * Thin proxy over the (server-only) Market Data Service — client components
 * fetch this instead of importing `lib/market-data.ts` directly, so the FMP
 * API key never reaches the browser.
 */
export async function GET(request: Request) {
  const unauthorized = await requireProxySession();
  if (unauthorized) return unauthorized;

  const { searchParams } = new URL(request.url);
  const symbols = (searchParams.get("symbols") ?? "")
    .split(",")
    .map((symbol) => symbol.trim())
    .filter(Boolean);

  if (symbols.length === 0) {
    return NextResponse.json({ quotes: {} });
  }

  const quotes = await getQuotes(symbols);
  return NextResponse.json({ quotes: Object.fromEntries(quotes) });
}
