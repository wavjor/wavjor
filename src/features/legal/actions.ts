"use server";

import { revalidatePath } from "next/cache";
import { resolveSession } from "@/lib/session";
import { requirePanelAdmin } from "@/lib/admin/guard";
import { recordLegalAcceptanceSchema, setLegalDocumentVersionSchema } from "@/features/legal/schema";
import {
  getUserLegalAcceptanceStatus,
  listCurrentLegalDocumentVersions,
  recordLegalAcceptance,
  setLegalDocumentVersion,
} from "@/features/legal/repository";
import type { LegalDocumentVersion, UserLegalAcceptanceStatus } from "@/features/legal/types";

export async function getLegalAcceptanceStatus(): Promise<
  { error: string } | { success: true; statuses: UserLegalAcceptanceStatus[] }
> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return { error: isPreview ? "Not available in preview mode." : "Not authenticated." };
  }
  const statuses = await getUserLegalAcceptanceStatus(supabase, user.id);
  return { success: true, statuses };
}

export async function recordCurrentLegalAcceptance(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = recordLegalAcceptanceSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return { error: isPreview ? "Not available in preview mode." : "Not authenticated." };
  }

  await recordLegalAcceptance(supabase, {
    userId: user.id,
    // Cast is safe — zod's `.enum(LEGAL_DOCUMENT_TYPES)` already validated it above.
    documentType: parsed.data.documentType as UserLegalAcceptanceStatus["documentType"],
    version: parsed.data.version,
  });

  revalidatePath("/settings/profile");
  return { success: true };
}

export async function getPublicLegalDocumentVersions(): Promise<LegalDocumentVersion[]> {
  const { supabase } = await resolveSession();
  return listCurrentLegalDocumentVersions(supabase);
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

export async function setLegalDocumentVersionAdmin(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = setLegalDocumentVersionSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  await requirePanelAdmin();

  await setLegalDocumentVersion({
    documentType: parsed.data.documentType as LegalDocumentVersion["documentType"],
    version: parsed.data.version,
    effectiveDate: parsed.data.effectiveDate,
  });

  revalidatePath("/privacy");
  revalidatePath("/terms");
  revalidatePath("/admin");
  return { success: true };
}
