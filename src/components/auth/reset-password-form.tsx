"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { requestPasswordResetSchema, type RequestPasswordResetInput } from "@/features/auth/schema";
import { requestPasswordReset } from "@/features/auth/actions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AuthAlert } from "@/components/auth/auth-alert";
import { AuthCardAccent } from "@/components/auth/auth-card-accent";
import { AuthSubmitButton } from "@/components/auth/auth-submit-button";
import { AUTH_CARD_CLASS, AUTH_FIELD_CLASS, AUTH_LABEL_CLASS } from "@/components/auth/auth-styles";

export function ResetPasswordForm() {
  const [isPending, startTransition] = useTransition();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RequestPasswordResetInput>({ resolver: zodResolver(requestPasswordResetSchema) });

  function onSubmit(data: RequestPasswordResetInput) {
    setError(null);
    startTransition(async () => {
      const result = await requestPasswordReset(data);
      if ("error" in result) {
        setError(result.error);
      } else {
        setSent(true);
      }
    });
  }

  return (
    <Card className={AUTH_CARD_CLASS}>
      <AuthCardAccent />
      <CardHeader className="items-center text-center">
        <CardTitle className="text-2xl font-semibold tracking-tight">Reset your password</CardTitle>
        <CardDescription>We&apos;ll email you a link to set a new password.</CardDescription>
      </CardHeader>
      <CardContent>
        {sent ? (
          <AuthAlert variant="success">
            If an account exists for that email, a reset link is on its way.
          </AuthAlert>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
            {error && <AuthAlert variant="error">{error}</AuthAlert>}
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
            <AuthSubmitButton isPending={isPending} pendingLabel="Sending...">
              Send reset link
            </AuthSubmitButton>
          </form>
        )}
        <p className="text-muted-foreground mt-4 text-center text-sm">
          <Link
            href="/login"
            className="text-foreground hover:text-primary underline underline-offset-4"
          >
            Back to login
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
