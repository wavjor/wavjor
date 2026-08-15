import { NextResponse } from "next/server";
import { searchSymbols } from "@/lib/market-data";
import { requireProxySession } from "@/lib/api-auth";

/** Thin proxy over the (server-only) Market Data Service's live symbol search — see `src/app/api/market-data/route.ts` for why this can't be called directly from client code. */
export async function GET(request: Request) {
  const unauthorized = await requireProxySession();
  if (unauthorized) return unauthorized;

  const { searchParams } = new URL(request.url);
  const query = searchParams.get("query") ?? "";

  const results = await searchSymbols(query);
  return NextResponse.json({ results });
}
