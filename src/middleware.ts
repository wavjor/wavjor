import { NextResponse, type NextRequest } from "next/server";
import { isDevPreviewEnabled } from "@/lib/dev-preview";
import { updateSession } from "@/lib/supabase/middleware";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/watchlist",
  "/portfolio",
  "/alerts",
  "/assistant",
  "/settings",
];

const AUTH_ROUTES = ["/login", "/signup"];

export async function middleware(request: NextRequest) {
  // Always refresh the real session first — dev-preview only relaxes the
  // "must be logged in" check below when there's genuinely no session; a
  // real user's cookies still get refreshed and their routing (e.g. being
  // bounced off /login once already signed in) still behaves normally even
  // with NEXT_PUBLIC_DEV_PREVIEW=true left on.
  const { supabaseResponse, user } = await updateSession(request);

  const isProtectedRoute = PROTECTED_PREFIXES.some((prefix) =>
    request.nextUrl.pathname.startsWith(prefix),
  );

  if (isProtectedRoute && !user && !isDevPreviewEnabled) {
    const redirectUrl = new URL("/login", request.url);
    redirectUrl.searchParams.set("redirectTo", request.nextUrl.pathname);
    return NextResponse.redirect(redirectUrl);
  }

  if (AUTH_ROUTES.includes(request.nextUrl.pathname) && user) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return supabaseResponse;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
