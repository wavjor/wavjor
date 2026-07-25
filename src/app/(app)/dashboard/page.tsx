import type { Metadata } from "next";
import { DEV_PREVIEW_PROFILE, isDevPreviewEnabled } from "@/lib/dev-preview";
import { createClient } from "@/lib/supabase/server";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const displayName = isDevPreviewEnabled ? DEV_PREVIEW_PROFILE.full_name : await getDisplayName();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Welcome{displayName ? `, ${displayName}` : ""}
        </h1>
        <p className="text-muted-foreground">
          Here&apos;s what&apos;s happening with your account.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Nothing here yet</CardTitle>
          <CardDescription>
            Watchlists, portfolios, and market data land in upcoming phases. Your account is set up
            and ready.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}

async function getDisplayName() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", user.id)
    .single();

  return profile?.full_name || user.email;
}
