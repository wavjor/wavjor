"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Camera, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { updateProfileSchema, type UpdateProfileInput } from "@/features/settings/schema";
import { updateProfile, updateLocalePreference, uploadAvatar, removeAvatar } from "@/features/settings/actions";
import { SUPPORTED_LOCALES, type Locale } from "@/i18n/locales";
import { useUIStore } from "@/stores/ui-store";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DataExportCard } from "@/components/settings/data-export-card";
import { AccountDeletionCard } from "@/components/settings/account-deletion-card";
import type { AccountDeletionState } from "@/features/account-deletion/types";
import { LegalAcceptanceCard } from "@/components/settings/legal-acceptance-card";
import type { UserLegalAcceptanceStatus } from "@/features/legal/types";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const TIMEZONES = [
  { value: "UTC", label: "UTC — Coordinated Universal Time" },
  { value: "Europe/Istanbul", label: "Istanbul (TRT)" },
  { value: "Europe/London", label: "London (GMT/BST)" },
  { value: "Europe/Berlin", label: "Berlin (CET/CEST)" },
  { value: "America/New_York", label: "New York (ET)" },
  { value: "America/Chicago", label: "Chicago (CT)" },
  { value: "America/Los_Angeles", label: "Los Angeles (PT)" },
  { value: "Asia/Dubai", label: "Dubai (GST)" },
  { value: "Asia/Singapore", label: "Singapore (SGT)" },
  { value: "Asia/Tokyo", label: "Tokyo (JST)" },
  { value: "Australia/Sydney", label: "Sydney (AEST/AEDT)" },
];

const ACCEPTED_AVATAR_TYPES = "image/jpeg,image/png,image/webp";

function initialsFrom(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "W";
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

const LOCALE_LABEL: Record<Locale, string> = {
  en: "English",
  tr: "Türkçe",
};

// Deliberately NOT sourced from `t()`: at the moment this fires, `t` is
// still bound to the PRE-switch locale (next-intl's messages only update
// after `router.refresh()` re-renders with the new locale), so a `t()`
// call here would show the confirmation in the wrong language.
const LANGUAGE_UPDATED_MESSAGE: Record<Locale, string> = {
  en: "Language updated.",
  tr: "Dil güncellendi.",
};

export function ProfileForm({
  defaultFullName = "",
  email = "",
  defaultLocale = "en",
  defaultAvatarUrl = null,
  deletionState,
  legalStatuses,
}: {
  defaultFullName?: string;
  email?: string;
  defaultLocale?: Locale;
  defaultAvatarUrl?: string | null;
  deletionState: AccountDeletionState;
  legalStatuses: UserLegalAcceptanceStatus[];
}) {
  const router = useRouter();
  const t = useTranslations("settingsProfile");
  const tCommon = useTranslations("common");
  const [isPending, startTransition] = useTransition();
  const [isLocalePending, startLocaleTransition] = useTransition();
  const [isAvatarPending, startAvatarTransition] = useTransition();
  const [locale, setLocale] = useState<Locale>(defaultLocale);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(defaultAvatarUrl);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const timezone = useUIStore((state) => state.timezone);
  const setTimezone = useUIStore((state) => state.setTimezone);
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<UpdateProfileInput>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: { fullName: defaultFullName },
  });
  const fullName = watch("fullName");

  function handleTimezoneChange(value: string | null) {
    if (!value) return;
    setTimezone(value);
    toast.success(t("timezoneUpdated"));
  }

  function handleLocaleChange(value: string | null) {
    if (!value || !SUPPORTED_LOCALES.includes(value as Locale)) return;
    const next = value as Locale;
    setLocale(next);
    startLocaleTransition(async () => {
      const result = await updateLocalePreference({ locale: next });
      if ("error" in result) {
        toast.error(result.error);
        setLocale(defaultLocale);
        return;
      }
      toast.success(LANGUAGE_UPDATED_MESSAGE[next]);
      router.refresh();
    });
  }

  function handleAvatarSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // allow re-selecting the same file later
    if (!file) return;

    // Immediate local preview, before the real upload resolves — replaced
    // by the real stored URL (or reverted on error) once the action returns.
    const objectUrl = URL.createObjectURL(file);
    setAvatarPreview(objectUrl);

    const formData = new FormData();
    formData.set("file", file);

    startAvatarTransition(async () => {
      const result = await uploadAvatar(formData);
      URL.revokeObjectURL(objectUrl);
      setAvatarPreview(null);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setAvatarUrl(result.avatarUrl);
      toast.success(t("photoUpdated"));
    });
  }

  function handleAvatarRemove() {
    startAvatarTransition(async () => {
      const result = await removeAvatar();
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setAvatarUrl(null);
      toast.success(t("photoRemoved"));
    });
  }

  function onSubmit(data: UpdateProfileInput) {
    startTransition(async () => {
      const result = await updateProfile(data);
      if ("error" in result) {
        toast.error(result.error);
      } else {
        toast.success(t("profileUpdated"));
      }
    });
  }

  const displayedAvatarSrc = avatarPreview ?? avatarUrl ?? undefined;

  return (
    <div className="flex flex-col gap-6">
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle>{t("brandingTitle")}</CardTitle>
          <CardDescription>{t("brandingDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-4">
            <Avatar size="lg">
              {displayedAvatarSrc && <AvatarImage src={displayedAvatarSrc} alt="" />}
              <AvatarFallback className="bg-primary/10 text-primary text-lg font-semibold">
                {initialsFrom(fullName || defaultFullName)}
              </AvatarFallback>
            </Avatar>
            <div className="flex flex-col gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED_AVATAR_TYPES}
                onChange={handleAvatarSelect}
                className="sr-only"
                aria-label={avatarUrl ? t("replacePhoto") : t("uploadPhoto")}
              />
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isAvatarPending}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-fit gap-1.5"
                >
                  {isAvatarPending ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Camera className="size-3.5" aria-hidden="true" />
                  )}
                  {isAvatarPending ? t("uploading") : avatarUrl ? t("replacePhoto") : t("uploadPhoto")}
                </Button>
                {avatarUrl && !isAvatarPending && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleAvatarRemove}
                    className="text-muted-foreground hover:text-destructive w-fit gap-1"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                    {t("removePhoto")}
                  </Button>
                )}
              </div>
              <p className="text-muted-foreground text-xs">{t("photoHint")}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle>{t("profileTitle")}</CardTitle>
          <CardDescription>{t("profileDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
            <div className="flex flex-col gap-2">
              <Label htmlFor="email">{t("email")}</Label>
              <Input id="email" type="email" defaultValue={email} disabled readOnly />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="fullName">{t("fullName")}</Label>
              <Input id="fullName" autoComplete="name" {...register("fullName")} />
              {errors.fullName && (
                <p className="text-destructive text-sm">{errors.fullName.message}</p>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="timezone">{t("timezone")}</Label>
              <Select value={timezone} onValueChange={handleTimezoneChange}>
                <SelectTrigger id="timezone">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIMEZONES.map((tz) => (
                    <SelectItem key={tz.value} value={tz.value}>
                      {tz.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-muted-foreground text-xs">{t("timezoneHint")}</p>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="locale">{t("language")}</Label>
              <Select value={locale} onValueChange={handleLocaleChange} disabled={isLocalePending}>
                <SelectTrigger id="locale">
                  <SelectValue>{(value: Locale) => LOCALE_LABEL[value]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {SUPPORTED_LOCALES.map((code) => (
                    <SelectItem key={code} value={code}>
                      {LOCALE_LABEL[code]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-muted-foreground text-xs">{t("languageHint")}</p>
            </div>
            <Button type="submit" disabled={isPending} className="w-fit">
              {isPending ? tCommon("saving") : tCommon("saveChanges")}
            </Button>
          </form>
        </CardContent>
      </Card>

      <DataExportCard />
      <LegalAcceptanceCard statuses={legalStatuses} />
      <AccountDeletionCard email={email} initialState={deletionState} />
    </div>
  );
}
