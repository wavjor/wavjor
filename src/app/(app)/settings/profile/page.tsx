import type { Metadata } from "next";
import { DEV_PREVIEW_PROFILE, DEV_PREVIEW_USER } from "@/lib/dev-preview";
import { resolveSession } from "@/lib/session";
import { ProfileForm } from "@/components/settings/profile-form";

export const metadata: Metadata = { title: "Profile settings" };

export default async function ProfileSettingsPage() {
  const { user, isPreview, supabase } = await resolveSession();

  if (isPreview) {
    return (
      <ProfileForm
        defaultFullName={DEV_PREVIEW_PROFILE.full_name ?? ""}
        email={DEV_PREVIEW_USER.email ?? ""}
      />
    );
  }

  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", user.id)
    .single();

  return <ProfileForm defaultFullName={profile?.full_name ?? ""} email={user.email ?? ""} />;
}
