import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import type { Database } from "@/types/database.types";

// Plain anon-key client, no cookies — trackFmpCall() has no request context
// (market-data.ts is a shared, unauthenticated-capable service; dev-preview
// and anonymous quote fetches call it too) and doesn't need one: the RPC is
// `security definer` and granted to `public`. One instance reused across
// every call, not created per-request.
const usageClient = createSupabaseClient<Database>(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

/**
 * Fire-and-forget: increments the shared, global (not per-user — see the
 * admin-panel ticket's scoping decision) daily FMP-call counter that powers
 * the admin panel's System Health card. Never awaited by callers and never
 * throws — a counting failure must not affect market data fetching itself,
 * the same "enrichment never gates the real feature" principle used
 * everywhere else in `market-data.ts`.
 */
export function trackFmpCall(): void {
  usageClient.rpc("increment_fmp_usage").then(
    () => {},
    () => {},
  );
}
