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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { AuthAlert } from "@/components/auth/auth-alert";
import { AuthCardAccent } from "@/components/auth/auth-card-accent";
import { AuthSubmitButton } from "@/components/auth/auth-submit-button";
import { AUTH_CARD_CLASS, AUTH_FIELD_CLASS, AUTH_LABEL_CLASS } from "@/components/auth/auth-styles";

export function SignupForm() {
  const [isPending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SignupInput>({ resolver: zodResolver(signupSchema) });

  function onSubmit(data: SignupInput) {
    setFormError(null);
    startTransition(async () => {
      const result = await signUp(data);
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
          <AuthSubmitButton isPending={isPending} pendingLabel="Creating account...">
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
