import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const signupSchema = z
  .object({
    fullName: z.string().min(2, "Enter your full name."),
    email: z.string().email("Enter a valid email address."),
    password: z.string().min(8, "Password must be at least 8 characters."),
    confirmPassword: z.string(),
    // Legal/Compliance Technical Completion (Pre-Phase-31 pass) — required,
    // never pre-checked (see signup-form.tsx). The content behind /privacy
    // and /terms is still the honest "pending counsel" placeholder from
    // Phase 19 — this checkbox records acknowledgment of THAT real,
    // currently-live version, not a fabricated final policy.
    acceptedLegalTerms: z.literal(true, {
      message: "You must acknowledge the Privacy Policy and Terms of Service to continue.",
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords don't match.",
    path: ["confirmPassword"],
  });
export type SignupInput = z.infer<typeof signupSchema>;

export const requestPasswordResetSchema = z.object({
  email: z.string().email("Enter a valid email address."),
});
export type RequestPasswordResetInput = z.infer<typeof requestPasswordResetSchema>;

export const resendVerificationEmailSchema = z.object({
  email: z.string().email("Enter a valid email address."),
});
export type ResendVerificationEmailInput = z.infer<typeof resendVerificationEmailSchema>;

export const updatePasswordSchema = z
  .object({
    password: z.string().min(8, "Password must be at least 8 characters."),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords don't match.",
    path: ["confirmPassword"],
  });
export type UpdatePasswordInput = z.infer<typeof updatePasswordSchema>;
