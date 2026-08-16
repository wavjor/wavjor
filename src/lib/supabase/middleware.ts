import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import type { Database } from "@/types/database.types";
import { LOCALE_COOKIE_NAME, LOCALE_COOKIE_OPTIONS, isSupportedLocale } from "@/i18n/locales";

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

  // Internationalization V1 (Phase 12) locale-persistence fix — the ONLY
  // place `user_settings.locale` (the EXPLICIT SAVED USER PREFERENCE) gets
  // synced into the resolution cookie for a request that doesn't already
  // carry one. Root cause this closes: `src/i18n/request.ts` only ever
  // reads the `wavjor-locale` COOKIE — it never reads the database — so a
  // real saved preference was silently ignored on any browser/device whose
  // cookie was missing or cleared (a new device, a cleared cookie jar, an
  // incognito window), even though `updateLocalePreference()` had already
  // persisted it. `updateLocalePreference()` itself still sets the cookie
  // directly at save time (same-device case, zero extra cost); this only
  // covers the "no cookie yet" case, so it's a single extra indexed
  // `user_settings` row read — never on every request, only when there's
  // nothing cheaper to trust yet.
  //
  // Mutating `request.cookies` (not just `supabaseResponse.cookies`) BEFORE
  // rebuilding `supabaseResponse` from `requestHeaders` is required for the
  // SAME request's own Server Component render to see the synced locale —
  // identical technique to the Supabase `setAll` cookie sync two lines
  // above, which is why this can't just append a cookie onto the response.
  if (user && !isSupportedLocale(request.cookies.get(LOCALE_COOKIE_NAME)?.value)) {
    const { data: settingsRow } = await supabase
      .from("user_settings")
      .select("locale")
      .eq("user_id", user.id)
      .maybeSingle();

    if (isSupportedLocale(settingsRow?.locale)) {
      request.cookies.set(LOCALE_COOKIE_NAME, settingsRow.locale);
      supabaseResponse = NextResponse.next({ request: { headers: requestHeaders } });
      supabaseResponse.cookies.set(LOCALE_COOKIE_NAME, settingsRow.locale, LOCALE_COOKIE_OPTIONS);
    }
  }

  return { supabaseResponse, user, supabase };
}
