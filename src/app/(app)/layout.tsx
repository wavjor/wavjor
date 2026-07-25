import { redirect } from "next/navigation";
import { DEV_PREVIEW_USER, isDevPreviewEnabled } from "@/lib/dev-preview";
import { createClient } from "@/lib/supabase/server";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { AppTopbar } from "@/components/layout/app-topbar";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const email = isDevPreviewEnabled ? DEV_PREVIEW_USER.email : await getAuthenticatedEmail();

  return (
    <div className="flex min-h-svh">
      <AppSidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppTopbar email={email} />
        <main className="flex-1 overflow-y-auto p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}

async function getAuthenticatedEmail() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Belt and suspenders: middleware already redirects unauthenticated
  // requests away from this route group, but a layout that renders
  // authenticated-only UI should never trust that alone.
  if (!user) {
    redirect("/login");
  }

  return user.email ?? "";
}
