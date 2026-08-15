import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import type { Database } from "@/types/database.types";

/**
 * `extraRequestHeaders` (Security V1 Completion, Pre-Phase-31 pass) — lets
 * the caller forward additional headers (the CSP nonce) onto the request
 * Next actually renders the page from, so a Server Component can read them
 * back via `next/headers`' `headers()`. Merged onto a COPY of the real
 * request headers, never mutating `request.headers` itself.
 */
export async function updateSession(request: NextRequest, extraRequestHeaders?: Headers) {
  const requestHeaders = new Headers(request.headers);
  extraRequestHeaders?.forEach((value, key) => requestHeaders.set(key, value));

  let supabaseResponse = NextResponse.next({ request: { headers: requestHeaders } });

  const supabase = createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request: { headers: requestHeaders } });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Do not remove: calling getUser() (not getSession()) is what actually
  // validates the token and triggers a refresh when it's expired.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return { supabaseResponse, user, supabase };
}
