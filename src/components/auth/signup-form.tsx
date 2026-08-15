"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { signupSchema, type SignupInput } from "@/features/auth/schema";
import { signUp } from "@/features/auth/actions";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { AuthAlert } from "@/components/auth/auth-alert";
import { AuthCardAccent } from "@/components/auth/auth-card-accent";
import { AuthSubmitButton } from "@/components/auth/auth-submit-button";
import { AUTH_CARD_CLASS, AUTH_FIELD_CLASS, AUTH_LABEL_CLASS } from "@/components/auth/auth-styles";

export function SignupForm() {
  const [isPending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  // Legal/Compliance Technical Completion (Pre-Phase-31 pass) — plain local
  // state, not RHF `register()`: Base UI's `Checkbox.Root` isn't a native
  // `<input>`, so it doesn't participate in RHF's ref-based registration
  // the same way `Input`/`PasswordInput` do (same reason `Select`/`Switch`
  // elsewhere in this codebase are always driven by their own controlled
  // state, never `register()`). Never pre-checked (no dark pattern) — the
  // real enforcement is server-side (`signupSchema`'s `z.literal(true)`);
  // this is just the client-side affordance that prevents an accidental
  // empty submit.
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    // A placeholder so RHF's own schema check on THIS field never blocks
    // submit — the checkbox's real value is substituted in below, and the
    // real enforcement is the server action's own `signupSchema.safeParse`.
    // Client-side, the actual gate is the disabled submit button.
    defaultValues: { acceptedLegalTerms: true },
  });

  function onSubmit(data: SignupInput) {
    setFormError(null);
    startTransition(async () => {
      const result = await signUp({ ...data, acceptedLegalTerms: acceptedTerms });
      if (result?.error) {
        setFormError(result.error);
      }
    });
  }

  return (
    <Card className={AUTH_CARD_CLASS}>
      <AuthCardAccent />
      <CardHeader className="items-center text-center">
        <CardTitle className="text-2xl font-semibold tracking-tight">Create an account</CardTitle>
        <CardDescription>Start tracking markets with Wavjor.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
          {formError && <AuthAlert variant="error">{formError}</AuthAlert>}
          <div className="flex flex-col gap-2">
            <Label htmlFor="fullName" className={AUTH_LABEL_CLASS}>
              Full name
            </Label>
            <Input
              id="fullName"
              autoComplete="name"
              className={AUTH_FIELD_CLASS}
              {...register("fullName")}
            />
            {errors.fullName && (
              <p className="text-destructive text-sm">{errors.fullName.message}</p>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="email" className={AUTH_LABEL_CLASS}>
              Email
            </Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              className={AUTH_FIELD_CLASS}
              {...register("email")}
            />
            {errors.email && <p className="text-destructive text-sm">{errors.email.message}</p>}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="password" className={AUTH_LABEL_CLASS}>
              Password
            </Label>
            <PasswordInput
              id="password"
              autoComplete="new-password"
              className={AUTH_FIELD_CLASS}
              {...register("password")}
            />
            {errors.password && (
              <p className="text-destructive text-sm">{errors.password.message}</p>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="confirmPassword" className={AUTH_LABEL_CLASS}>
              Confirm password
            </Label>
            <PasswordInput
              id="confirmPassword"
              autoComplete="new-password"
              className={AUTH_FIELD_CLASS}
              {...register("confirmPassword")}
            />
            {errors.confirmPassword && (
              <p className="text-destructive text-sm">{errors.confirmPassword.message}</p>
            )}
          </div>
          <div className="flex items-start gap-2">
            <Checkbox
              id="acceptedLegalTerms"
              checked={acceptedTerms}
              onCheckedChange={(checked) => setAcceptedTerms(checked === true)}
              className="mt-0.5"
            />
            <Label htmlFor="acceptedLegalTerms" className="text-muted-foreground text-xs font-normal">
              I acknowledge the{" "}
              <Link href="/privacy" target="_blank" className="text-foreground underline underline-offset-4">
                Privacy Policy
              </Link>{" "}
              and{" "}
              <Link href="/terms" target="_blank" className="text-foreground underline underline-offset-4">
                Terms of Service
              </Link>{" "}
              — currently pending final legal review.
            </Label>
          </div>
          <AuthSubmitButton isPending={isPending} pendingLabel="Creating account..." disabled={!acceptedTerms}>
            Create account
          </AuthSubmitButton>
        </form>
        <div className="mt-4">
          <OAuthButtons />
        </div>
        <p className="text-muted-foreground mt-4 text-center text-sm">
          Already have an account?{" "}
          <Link
            href="/login"
            className="text-foreground hover:text-primary underline underline-offset-4"
          >
            Log in
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
