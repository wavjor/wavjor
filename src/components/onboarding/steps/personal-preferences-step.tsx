"use client";

import { useEffect, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { OnboardingStepShell } from "@/components/onboarding/onboarding-step-shell";
import { TIMEZONES } from "@/lib/timezones";
import {
  savePersonalPreferencesSchema,
  type SavePersonalPreferencesInput,
} from "@/features/onboarding/schema";
import { savePersonalPreferences } from "@/features/onboarding/actions";
import type { PreferredCurrency } from "@/types/database.types";

const CURRENCIES: { value: PreferredCurrency; label: string }[] = [
  { value: "USD", label: "US Dollar (USD)" },
  { value: "TRY", label: "Turkish Lira (TRY)" },
];

export function PersonalPreferencesStep({
  defaultFullName,
  defaultTimezone,
  defaultPreferredCurrency,
  onBack,
  onSaved,
}: {
  defaultFullName: string;
  defaultTimezone: string | null;
  defaultPreferredCurrency: PreferredCurrency;
  onBack: () => void;
  onSaved: (values: SavePersonalPreferencesInput) => void;
}) {
  const [isPending, startTransition] = useTransition();
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<SavePersonalPreferencesInput>({
    resolver: zodResolver(savePersonalPreferencesSchema),
    defaultValues: {
      fullName: defaultFullName,
      timezone: defaultTimezone ?? "UTC",
      preferredCurrency: defaultPreferredCurrency,
    },
  });
  const timezone = watch("timezone");
  const preferredCurrency = watch("preferredCurrency");

  // Detect the browser's time zone once, client-side only (avoids an SSR/
  // client hydration mismatch), and only when the user has no saved
  // timezone yet — resuming onboarding with a previously-saved value wins.
  useEffect(() => {
    if (defaultTimezone) return;
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (TIMEZONES.some((tz) => tz.value === detected)) {
      setValue("timezone", detected);
    }
    // Intentionally runs once on mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onSubmit(data: SavePersonalPreferencesInput) {
    startTransition(async () => {
      const result = await savePersonalPreferences(data);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      onSaved(data);
    });
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <OnboardingStepShell
        title="Personal preferences"
        description="Tell us a bit about yourself — you can change these later in Settings."
        footer={
          <>
            <Button type="button" variant="ghost" onClick={onBack} disabled={isPending}>
              Back
            </Button>
            <Button type="submit" disabled={isPending} className="ml-auto">
              {isPending ? "Saving..." : "Continue"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor="fullName">Full name</Label>
          <Input id="fullName" autoComplete="name" {...register("fullName")} />
          {errors.fullName && <p className="text-destructive text-sm">{errors.fullName.message}</p>}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="timezone">Time zone</Label>
          <Select value={timezone} onValueChange={(value) => value && setValue("timezone", value)}>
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
          {errors.timezone && <p className="text-destructive text-sm">{errors.timezone.message}</p>}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="preferredCurrency">Preferred currency</Label>
          <Select
            value={preferredCurrency}
            onValueChange={(value) =>
              value && setValue("preferredCurrency", value as PreferredCurrency)
            }
          >
            <SelectTrigger id="preferredCurrency">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CURRENCIES.map((currency) => (
                <SelectItem key={currency.value} value={currency.value}>
                  {currency.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </OnboardingStepShell>
    </form>
  );
}
