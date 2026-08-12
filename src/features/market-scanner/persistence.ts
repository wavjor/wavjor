import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { MarketScannerRepository } from "@/features/market-scanner/in-memory-repository";
import { createSupabaseMarketScannerRepository } from "@/features/market-scanner/repository";

/**
 * The Market Scanner persistence's server-only production entry point —
 * mirrors `radar-engine/persistence.ts` exactly.
 *
 * NOTE: the backing migration
 * (`20260813010000_market_scanner_persistence.sql`) exists locally and has
 * deliberately NOT been applied to the shared Supabase project — until it
 * is, every repository method fails at query time and `service.ts`'s own
 * try/catch degrades the run to non-persisted (never a thrown error, never
 * fabricated state).
 */
export async function getMarketScannerRepository(): Promise<MarketScannerRepository> {
  const client = await createClient();
  const adminClient = createAdminClient();
  return createSupabaseMarketScannerRepository({ client, adminClient });
}
