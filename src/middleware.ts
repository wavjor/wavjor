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
  "/admin",
];

const ADMIN_PREFIX = "/admin";
const PANEL_ROLES = new Set(["admin", "super_admin"]);

const AUTH_ROUTES = ["/login", "/signup"];

export async function middleware(request: NextRequest) {
  // Always refresh the real session first — dev-preview only relaxes the
  // "must be logged in" check below when there's genuinely no session; a
  // real user's cookies still get refreshed and their routing (e.g. being
  // bounced off /login once already signed in) still behaves normally even
  // with NEXT_PUBLIC_DEV_PREVIEW=true left on.
  const { supabaseResponse, user, supabase } = await updateSession(request);

  const isProtectedRoute = PROTECTED_PREFIXES.some((prefix) =>
    request.nextUrl.pathname.startsWith(prefix),
  );

  if (isProtectedRoute && !user && !isDevPreviewEnabled) {
    const redirectUrl = new URL("/login", request.url);
    redirectUrl.searchParams.set("redirectTo", request.nextUrl.pathname);
    return NextResponse.redirect(redirectUrl);
  }

  // First layer of /admin RBAC — the authoritative check is
  // requirePanelAdmin() in the admin route's own layout (Server Component),
  // this is just the fast fail so an unauthorized user never sees so much
  // as a flash of the admin shell. Dev-preview's demo user has no real
  // profiles row, so it's redirected here too, same as any role-less user —
  // testing /admin locally requires a real Supabase user with admin_role
  // set to 'admin'/'super_admin'.
  if (request.nextUrl.pathname.startsWith(ADMIN_PREFIX)) {
    if (!user) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
    const { data: profile } = await supabase
      .from("profiles")
      .select("admin_role")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile?.admin_role || !PANEL_ROLES.has(profile.admin_role)) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
  }

  if (AUTH_ROUTES.includes(request.nextUrl.pathname) && user) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return supabaseResponse;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
