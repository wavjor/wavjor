import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import type { LegalDocumentType, LegalDocumentVersion, UserLegalAcceptanceStatus } from "@/features/legal/types";
import { LEGAL_DOCUMENT_TYPES } from "@/features/legal/types";

/** Public — read via anon/authenticated RLS policy, no admin client needed. */
export async function listCurrentLegalDocumentVersions(
  supabase: SupabaseClient<Database>,
): Promise<LegalDocumentVersion[]> {
  const { data, error } = await supabase
    .from("legal_documents")
    .select("document_type, version, effective_date")
    .order("document_type", { ascending: true });
  if (error) throw new Error(`legal_documents listCurrentLegalDocumentVersions failed: ${error.message}`);
  return (data ?? []).map((row) => ({
    documentType: row.document_type,
    version: row.version,
    effectiveDate: row.effective_date,
  }));
}

export async function getCurrentLegalDocumentVersion(
  supabase: SupabaseClient<Database>,
  documentType: LegalDocumentType,
): Promise<LegalDocumentVersion | null> {
  const { data, error } = await supabase
    .from("legal_documents")
    .select("document_type, version, effective_date")
    .eq("document_type", documentType)
    .maybeSingle();
  if (error) throw new Error(`legal_documents getCurrentLegalDocumentVersion failed: ${error.message}`);
  return data ? { documentType: data.document_type, version: data.version, effectiveDate: data.effective_date } : null;
}

export async function recordLegalAcceptance(
  supabase: SupabaseClient<Database>,
  params: { userId: string; documentType: LegalDocumentType; version: string },
): Promise<void> {
  const { error } = await supabase.from("legal_acceptances").insert({
    user_id: params.userId,
    document_type: params.documentType,
    version: params.version,
  });
  if (error) throw new Error(`legal_acceptances recordLegalAcceptance failed: ${error.message}`);
}

/**
 * Signup-time variant — `auth.signUp()` returns a real, trusted `user.id`
 * even when email confirmation is still pending (no session/cookie exists
 * yet at that point, so the RLS-scoped `legal_acceptances_insert_own`
 * policy would reject a self-insert). Safe here specifically because the
 * caller (`features/auth/actions.ts`'s `signUp()`) derives `userId` from
 * Supabase's own signup response, never from client input.
 */
export async function recordLegalAcceptanceAdmin(params: {
  userId: string;
  documentType: LegalDocumentType;
  version: string;
}): Promise<void> {
  const adminClient = createAdminClient();
  const { error } = await adminClient.from("legal_acceptances").insert({
    user_id: params.userId,
    document_type: params.documentType,
    version: params.version,
  });
  if (error) throw new Error(`legal_acceptances recordLegalAcceptanceAdmin failed: ${error.message}`);
}

/** One status row per document type, for the "accepted versions" Settings display and `needsReconsent()`. */
export async function getUserLegalAcceptanceStatus(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<UserLegalAcceptanceStatus[]> {
  const [{ data: current }, { data: accepted }] = await Promise.all([
    supabase.from("legal_documents").select("document_type, version"),
    supabase
      .from("legal_acceptances")
      .select("document_type, version, accepted_at")
      .eq("user_id", userId)
      .order("accepted_at", { ascending: false }),
  ]);

  const currentByType = new Map((current ?? []).map((row) => [row.document_type, row.version]));
  const latestAcceptedByType = new Map<LegalDocumentType, { version: string; acceptedAt: string }>();
  for (const row of accepted ?? []) {
    if (!latestAcceptedByType.has(row.document_type)) {
      latestAcceptedByType.set(row.document_type, { version: row.version, acceptedAt: row.accepted_at });
    }
  }

  return LEGAL_DOCUMENT_TYPES.map((documentType) => {
    const latest = latestAcceptedByType.get(documentType);
    return {
      documentType,
      currentVersion: currentByType.get(documentType) ?? null,
      acceptedVersion: latest?.version ?? null,
      acceptedAt: latest?.acceptedAt ?? null,
    };
  });
}

// ---------------------------------------------------------------------------
// Admin-only write (super_admin, gated in actions.ts)
// ---------------------------------------------------------------------------

export async function setLegalDocumentVersion(params: {
  documentType: LegalDocumentType;
  version: string;
  effectiveDate: string;
}): Promise<void> {
  const adminClient = createAdminClient();
  const { error } = await adminClient
    .from("legal_documents")
    .upsert(
      { document_type: params.documentType, version: params.version, effective_date: params.effectiveDate },
      { onConflict: "document_type" },
    );
  if (error) throw new Error(`legal_documents setLegalDocumentVersion failed: ${error.message}`);
}
