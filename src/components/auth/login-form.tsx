"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { loginSchema, type LoginInput } from "@/features/auth/schema";
import { signInWithPassword } from "@/features/auth/actions";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { AuthAlert } from "@/components/auth/auth-alert";
import { AuthCardAccent } from "@/components/auth/auth-card-accent";
import { AuthSubmitButton } from "@/components/auth/auth-submit-button";
import { AUTH_CARD_CLASS, AUTH_FIELD_CLASS, AUTH_LABEL_CLASS } from "@/components/auth/auth-styles";

export function LoginForm() {
  const [isPending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });

  function onSubmit(data: LoginInput) {
    setFormError(null);
    startTransition(async () => {
      const result = await signInWithPassword(data);
      if (result?.error) {
        setFormError(result.error);
      }
    });
  }

  return (
    <Card className={AUTH_CARD_CLASS}>
      <AuthCardAccent />
      <CardHeader className="items-center text-center">
        <CardTitle className="text-2xl font-semibold tracking-tight">Log in</CardTitle>
        <CardDescription>Enter your email and password to access your account.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
          {formError && <AuthAlert variant="error">{formError}</AuthAlert>}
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
            <div className="flex items-center justify-between">
              <Label htmlFor="password" className={AUTH_LABEL_CLASS}>
                Password
              </Label>
              <Link
                href="/reset-password"
                className="text-muted-foreground hover:text-primary text-sm underline-offset-4 hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <PasswordInput
              id="password"
              autoComplete="current-password"
              className={AUTH_FIELD_CLASS}
              {...register("password")}
            />
            {errors.password && (
              <p className="text-destructive text-sm">{errors.password.message}</p>
            )}
          </div>
          <AuthSubmitButton isPending={isPending} pendingLabel="Logging in...">
            Log in
          </AuthSubmitButton>
        </form>
        <div className="mt-4">
          <OAuthButtons />
        </div>
        <p className="text-muted-foreground mt-4 text-center text-sm">
          Don&apos;t have an account?{" "}
          <Link
            href="/signup"
            className="text-foreground hover:text-primary underline underline-offset-4"
          >
            Sign up
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
