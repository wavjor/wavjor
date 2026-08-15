import { z } from "zod";

/**
 * Account Deletion V1 — strong confirmation means "type your own email
 * address," not a bare confirm button. Compared case-insensitively against
 * the caller's real session email server-side (`actions.ts`) — never
 * trusted from the client alone.
 */
export const requestAccountDeletionSchema = z.object({
  confirmEmail: z.string().min(1, "Type your email address to confirm."),
});
export type RequestAccountDeletionInput = z.infer<typeof requestAccountDeletionSchema>;
