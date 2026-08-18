import { NextResponse, type NextRequest } from "next/server";
import { isDevPreviewEnabled } from "@/lib/dev-preview";
import { updateSession } from "@/lib/supabase/middleware";
import { buildContentSecurityPolicy, generateNonce } from "@/lib/csp";
import { env } from "@/lib/env";

const PROTECTED_PREFIXES = [
  "/today",
  "/radar",
  "/portfolio",
  "/assets",
  "/history",
  "/alerts",
  "/news",
  "/ai-analysis",
  "/settings",
  "/admin",
  "/onboarding",
];

const ADMIN_PREFIX = "/admin";
const PANEL_ROLES = new Set(["admin", "super_admin"]);

const AUTH_ROUTES = ["/login", "/signup"];
const ONBOARDING_ROUTE = "/onboarding";

export async function middleware(request: NextRequest) {
  // Security V1 Completion (Pre-Phase-31 pass) — generated once per request,
  // BEFORE updateSession(), so it can be forwarded as a request header
  // (`lib/supabase/middleware.ts`'s `extraRequestHeaders`) for the root
  // layout to read via `headers()` and hand to `next-themes`' ThemeProvider
  // (its own anti-flash inline script needs a real nonce — Next's automatic
  // self-nonce-detection only covers Next's OWN framework-injected inline
  // scripts, not a third-party library's). Production only — see below.
  const nonce = process.env.NODE_ENV === "production" ? generateNonce() : null;

  // Always refresh the real session first — dev-preview only relaxes the
  // "must be logged in" check below when there's genuinely no session; a
  // real user's cookies still get refreshed and their routing (e.g. being
  // bounced off /login once already signed in) still behaves normally even
  // with NEXT_PUBLIC_DEV_PREVIEW=true left on.
  const { supabaseResponse, user, supabase } = await updateSession(
    request,
    nonce ? new Headers({ "x-nonce": nonce }) : undefined,
  );
  const pathname = request.nextUrl.pathname;

  const isProtectedRoute = PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  const isOnboardingRoute = pathname === ONBOARDING_ROUTE;
  const isAuthRoute = AUTH_ROUTES.includes(pathname);

  if (isProtectedRoute && !user && !isDevPreviewEnabled) {
    const redirectUrl = new URL("/login", request.url);
    redirectUrl.searchParams.set("redirectTo", pathname);
    return NextResponse.redirect(redirectUrl);
  }

  // One combined profiles lookup covers both the onboarding gate below and
  // the /admin RBAC fast-fail, instead of querying twice. Dev-preview never
  // reaches here with a real `user`, so it's unaffected either way — a real
  // session's onboarding/role state always applies regardless of the flag.
  let profile: { admin_role: string | null; onboarding_complete: boolean } | null = null;
  if (user && (isProtectedRoute || isAuthRoute)) {
    const { data } = await supabase
      .from("profiles")
      .select("admin_role, onboarding_complete")
      .eq("id", user.id)
      .maybeSingle();
    profile = data;
  }

  if (user) {
    const onboardingComplete = profile?.onboarding_complete ?? false;
    // A user who hasn't finished onboarding can't reach any other protected
    // route — bounced to /onboarding until they do.
    if (!onboardingComplete && isProtectedRoute && !isOnboardingRoute) {
      return NextResponse.redirect(new URL(ONBOARDING_ROUTE, request.url));
    }
    // Conversely, a user who already finished it has no reason to see the
    // wizard again — send them straight to the new landing page.
    if (onboardingComplete && isOnboardingRoute) {
      return NextResponse.redirect(new URL("/today", request.url));
    }
  }

  // First layer of /admin RBAC — the authoritative check is
  // requirePanelAdmin() in the admin route's own layout (Server Component),
  // this is just the fast fail so an unauthorized user never sees so much
  // as a flash of the admin shell. Dev-preview's demo user has no real
  // profiles row, so it's redirected here too, same as any role-less user —
  // testing /admin locally requires a real Supabase user with admin_role
  // set to 'admin'/'super_admin'.
  if (pathname.startsWith(ADMIN_PREFIX)) {
    if (!user) {
      return NextResponse.redirect(new URL("/today", request.url));
    }
    if (!profile?.admin_role || !PANEL_ROLES.has(profile.admin_role)) {
      return NextResponse.redirect(new URL("/today", request.url));
    }
  }

  if (isAuthRoute && user) {
    const onboardingComplete = profile?.onboarding_complete ?? false;
    return NextResponse.redirect(
      new URL(onboardingComplete ? "/today" : ONBOARDING_ROUTE, request.url),
    );
  }

  // Security V1 Completion (Pre-Phase-31 pass) — nonce-based CSP.
  // Production only: `next dev`'s Fast Refresh relies on eval-based module
  // evaluation, which a strict script-src would break; dev mode was never
  // this app's real security boundary anyway.
  if (nonce) {
    supabaseResponse.headers.set(
      "Content-Security-Policy",
      buildContentSecurityPolicy({ nonce, supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL }),
    );
  }

  return supabaseResponse;
}

export const config = {
  // `dev/` is excluded so the Radar Presentation Visual Verification
  // Harness (`app/dev/radar-preview`) can be PROVEN to never trigger a
  // Supabase call of any kind (not even the routine session-refresh read
  // every other route gets) — see that route's own doc comment. The route
  // itself is separately hard-404'd outside `NODE_ENV === "development"`,
  // so this exclusion carries no production exposure.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|dev/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
