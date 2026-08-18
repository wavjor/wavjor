"use server";

import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import {
  loginSchema,
  requestPasswordResetSchema,
  resendVerificationEmailSchema,
  signupSchema,
} from "@/features/auth/schema";
import {
  getCurrentLegalDocumentVersion,
  recordLegalAcceptanceAdmin,
} from "@/features/legal/repository";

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

  redirect("/today");
}

export async function signUp(input: unknown): Promise<{ error: string }> {
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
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

  // Legal/Compliance Technical Completion (Pre-Phase-31 pass) — the
  // checkbox above already required `acceptedLegalTerms === true`; this
  // records WHICH real, currently-live version they acknowledged. Uses the
  // admin client (`recordLegalAcceptanceAdmin`) because no session/cookie
  // exists yet when email confirmation is pending — `data.user.id` is
  // Supabase's own trusted signup response, never client input. Best-effort:
  // a failure here must never block a real signup that otherwise succeeded.
  if (data.user) {
    for (const documentType of ["privacy", "terms"] as const) {
      try {
        const current = await getCurrentLegalDocumentVersion(supabase, documentType);
        if (current) {
          await recordLegalAcceptanceAdmin({
            userId: data.user.id,
            documentType,
            version: current.version,
          });
        }
      } catch (acceptanceError) {
        console.error(
          `[auth/actions] recording ${documentType} acceptance at signup failed`,
          acceptanceError,
        );
      }
    }
  }

  redirect(`/verify-email?email=${encodeURIComponent(parsed.data.email)}`);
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
  // Always call the real sign-out — safe no-op if there's no real session
  // (e.g. pure dev-preview with no login at all), but a genuinely
  // logged-in user must actually be signed out regardless of the
  // dev-preview flag, so they don't silently stay authenticated after
  // clicking "Sign out."
  const supabase = await createClient();
  await supabase.auth.signOut();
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

export async function resendVerificationEmail(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = resendVerificationEmailSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data.email,
    options: { emailRedirectTo: CALLBACK_URL },
  });
  if (error) {
    return { error: error.message };
  }

  return { success: true };
}
