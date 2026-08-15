"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Camera } from "lucide-react";
import { toast } from "sonner";
import { updateProfileSchema, type UpdateProfileInput } from "@/features/settings/schema";
import { updateProfile, updateLocalePreference } from "@/features/settings/actions";
import { SUPPORTED_LOCALES, type Locale } from "@/i18n/locales";
import { useUIStore } from "@/stores/ui-store";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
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

export function ProfileForm({
  defaultFullName = "",
  email = "",
  defaultLocale = "en",
  deletionState,
  legalStatuses,
}: {
  defaultFullName?: string;
  email?: string;
  defaultLocale?: Locale;
  deletionState: AccountDeletionState;
  legalStatuses: UserLegalAcceptanceStatus[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isLocalePending, startLocaleTransition] = useTransition();
  const [locale, setLocale] = useState<Locale>(defaultLocale);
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
    toast.success("Time zone updated.");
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
      toast.success("Language updated.");
      router.refresh();
    });
  }

  function onSubmit(data: UpdateProfileInput) {
    startTransition(async () => {
      const result = await updateProfile(data);
      if ("error" in result) {
        toast.error(result.error);
      } else {
        toast.success("Profile updated.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle>Branding</CardTitle>
          <CardDescription>Your avatar as it appears across Wavjor.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-4">
            <Avatar size="lg">
              <AvatarFallback className="bg-primary/10 text-primary text-lg font-semibold">
                {initialsFrom(fullName || defaultFullName)}
              </AvatarFallback>
            </Avatar>
            <div className="flex flex-col gap-1.5">
              <Button type="button" variant="outline" size="sm" disabled className="w-fit gap-1.5">
                <Camera className="size-3.5" aria-hidden="true" />
                Upload photo
              </Button>
              <p className="text-muted-foreground text-xs">PNG or JPG. Coming soon.</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>Update your personal information.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
            <div className="flex flex-col gap-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" defaultValue={email} disabled readOnly />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="fullName">Full name</Label>
              <Input id="fullName" autoComplete="name" {...register("fullName")} />
              {errors.fullName && (
                <p className="text-destructive text-sm">{errors.fullName.message}</p>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="timezone">Time zone</Label>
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
              <p className="text-muted-foreground text-xs">
                Saved locally on this device — applies to timestamps across Wavjor.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="locale">Language</Label>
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
              <p className="text-muted-foreground text-xs">
                Applies across Wavjor once saved — always wins over your browser&apos;s language.
              </p>
            </div>
            <Button type="submit" disabled={isPending} className="w-fit">
              {isPending ? "Saving..." : "Save changes"}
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
