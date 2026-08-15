import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Observability/Reliability V1 (Phase 16) — the one endpoint an external
 * uptime monitor / status page can poll. Deliberately unauthenticated (a
 * health check that requires a secret defeats the point) and deliberately
 * minimal: a single cheap query proves the app can reach Postgres at all,
 * nothing about per-feature health. Never leaks the underlying error detail
 * in the response body — only in server logs — since this endpoint is
 * public.
 */
export async function GET() {
  const startedAt = Date.now();

  try {
    const supabase = createAdminClient();
    const { error } = await supabase.from("profiles").select("id", { head: true, count: "exact" }).limit(1);
    if (error) throw new Error(error.message);

    return NextResponse.json({
      status: "ok",
      database: "ok",
      latencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[api/health] database check failed", error);
    return NextResponse.json(
      {
        status: "error",
        database: "error",
        latencyMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
      },
      { status: 503 },
    );
  }
}
