"use client";

import { useEffect, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { updatePasswordSchema, type UpdatePasswordInput } from "@/features/auth/schema";
import { createClient } from "@/lib/supabase/client";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AuthCardAccent } from "@/components/auth/auth-card-accent";
import { AuthSubmitButton } from "@/components/auth/auth-submit-button";
import { AUTH_CARD_CLASS, AUTH_FIELD_CLASS, AUTH_LABEL_CLASS } from "@/components/auth/auth-styles";

/**
 * Unlike the other auth forms, this one calls Supabase directly from the
 * browser instead of a Server Action. The reset-link redirect carries the
 * recovery token in the URL fragment, which only the browser client (not the
 * server) can see, and it establishes an in-browser recovery session that a
 * server action's cookie-based client wouldn't have access to.
 */
export function UpdatePasswordForm() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [ready, setReady] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<UpdatePasswordInput>({ resolver: zodResolver(updatePasswordSchema) });

  useEffect(() => {
    const supabase = createClient();

    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setReady(true);
      }
    });

    supabase.auth.getSession().then(({ data }) => {
      if (data.session) setReady(true);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  function onSubmit(data: UpdatePasswordInput) {
    startTransition(async () => {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password: data.password });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success("Password updated. Please log in again.");
      await supabase.auth.signOut();
      router.push("/login");
    });
  }

  return (
    <Card className={AUTH_CARD_CLASS}>
      <AuthCardAccent />
      <CardHeader className="items-center text-center">
        <CardTitle className="text-2xl font-semibold tracking-tight">Set a new password</CardTitle>
        <CardDescription>Choose a new password for your account.</CardDescription>
      </CardHeader>
      <CardContent>
        {!ready ? (
          <p className="text-muted-foreground text-sm">Verifying your reset link...</p>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password" className={AUTH_LABEL_CLASS}>
                New password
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
                Confirm new password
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
            <AuthSubmitButton isPending={isPending} pendingLabel="Updating...">
              Update password
            </AuthSubmitButton>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
