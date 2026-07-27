import "server-only";
import { redirect } from "next/navigation";
import { resolveSession } from "@/lib/session";
import type { AdminRole } from "@/types/database.types";

export type PanelAdminRole = "admin" | "super_admin";

export type PanelAdmin = {
  userId: string;
  email: string;
  adminRole: PanelAdminRole;
};

const PANEL_ROLES = new Set<AdminRole>(["admin", "super_admin"]);

/**
 * The Server Component–level authority for everything under `/admin` —
 * every page (or the shared `admin/layout.tsx`) must call this before
 * rendering anything privileged. Redirects to `/dashboard` for anyone whose
 * `profiles.admin_role` isn't `'admin'`/`'super_admin'` — note `'support'`/
 * `'billing_admin'` ARE staff at the DB level (`is_staff()` is true for any
 * non-null role, and can still read the full `profiles` table via RLS) but
 * are NOT panel admins by this app's product decision, so they're
 * redirected too, same as an ordinary user with no role at all.
 *
 * Reads the role via the caller's own RLS-bound client
 * (`profiles_select_own_or_staff` always allows `auth.uid() = id`, i.e.
 * reading your own row, regardless of role) keyed off `user.id` — which is
 * itself verified by Supabase's `getUser()` inside `resolveSession()`, not
 * a client-supplied claim. No service-role client needed just to read your
 * own row; that's reserved for the privileged writes in
 * `features/admin/actions.ts`.
 */
export async function requirePanelAdmin(): Promise<PanelAdmin> {
  const { user, supabase } = await resolveSession();
  if (!user) {
    redirect("/dashboard");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("admin_role")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile?.admin_role || !PANEL_ROLES.has(profile.admin_role)) {
    redirect("/dashboard");
  }

  return {
    userId: user.id,
    email: user.email ?? "",
    adminRole: profile.admin_role as PanelAdminRole,
  };
}
