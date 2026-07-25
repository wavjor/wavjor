import type { Metadata } from "next";
import { DEV_PREVIEW_PROFILE, DEV_PREVIEW_USER, isDevPreviewEnabled } from "@/lib/dev-preview";
import { createClient } from "@/lib/supabase/server";
import { ProfileForm } from "@/components/settings/profile-form";

export const metadata: Metadata = { title: "Profile settings" };

export default async function ProfileSettingsPage() {
  if (isDevPreviewEnabled) {
    return (
      <ProfileForm
        defaultFullName={DEV_PREVIEW_PROFILE.full_name ?? ""}
        email={DEV_PREVIEW_USER.email ?? ""}
      />
    );
  }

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

  return <ProfileForm defaultFullName={profile?.full_name ?? ""} email={user.email ?? ""} />;
}
