"use server";

import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { isDevPreviewEnabled } from "@/lib/dev-preview";
import { createClient } from "@/lib/supabase/server";
import { loginSchema, requestPasswordResetSchema, signupSchema } from "@/features/auth/schema";

const CALLBACK_URL = `${env.NEXT_PUBLIC_APP_URL}/api/auth/callback`;

export async function signInWithPassword(input: unknown): Promise<{ error: string }> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    return { error: error.message };
  }

  redirect("/dashboard");
}

export async function signUp(input: unknown): Promise<{ error: string }> {
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: CALLBACK_URL,
    },
  });
  if (error) {
    return { error: error.message };
  }

  redirect("/login?confirmEmail=1");
}

export async function signInWithGoogle(): Promise<{ error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: CALLBACK_URL },
  });

  if (error || !data.url) {
    return { error: error?.message ?? "Could not start Google sign-in." };
  }

  redirect(data.url);
}

export async function signOut(): Promise<never> {
  if (!isDevPreviewEnabled) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/login");
}

export async function requestPasswordReset(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = requestPasswordResetSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${env.NEXT_PUBLIC_APP_URL}/update-password`,
  });
  if (error) {
    return { error: error.message };
  }

  return { success: true };
}
