import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { DEV_PREVIEW_PROFILE, DEV_PREVIEW_USER } from "@/lib/dev-preview";
import { resolveSession } from "@/lib/session";
import { ProfileForm } from "@/components/settings/profile-form";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/i18n/locales";
import { getAccountDeletionState } from "@/features/account-deletion/repository";
import type { AccountDeletionState } from "@/features/account-deletion/types";
import { getUserLegalAcceptanceStatus } from "@/features/legal/repository";

export const metadata: Metadata = { title: "Profile settings" };

const INACTIVE_DELETION_STATE: AccountDeletionState = {
  status: "active",
  requestedAt: null,
  effectiveAt: null,
  cancelledAt: null,
};

export default async function ProfileSettingsPage() {
  const { user, isPreview, supabase } = await resolveSession();
  const rawLocale = await getLocale();
  const locale = isSupportedLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;

  if (isPreview) {
    return (
      <ProfileForm
        defaultFullName={DEV_PREVIEW_PROFILE.full_name ?? ""}
        email={DEV_PREVIEW_USER.email ?? ""}
        defaultLocale={locale}
        deletionState={INACTIVE_DELETION_STATE}
        legalStatuses={[]}
      />
    );
  }

  if (!user) return null;

  const [{ data: profile }, deletionState, legalStatuses] = await Promise.all([
    supabase.from("profiles").select("full_name, avatar_url").eq("id", user.id).single(),
    getAccountDeletionState(supabase, user.id),
    getUserLegalAcceptanceStatus(supabase, user.id),
  ]);

  return (
    <ProfileForm
      defaultFullName={profile?.full_name ?? ""}
      email={user.email ?? ""}
      defaultLocale={locale}
      defaultAvatarUrl={profile?.avatar_url ?? null}
      deletionState={deletionState}
      legalStatuses={legalStatuses}
    />
  );
}
