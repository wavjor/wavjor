import type { Metadata } from "next";
import { getPublicLegalDocumentVersions } from "@/features/legal/actions";

export const metadata: Metadata = { title: "Privacy Policy · Wavjor" };

/**
 * Legal/Compliance Infrastructure V1 (Phase 19) — a real, working page
 * (fixes the footer's previously-dead link), deliberately NOT a fabricated
 * privacy policy. The actual disclosures (what's collected, retention,
 * third-party processors, user rights) require real legal review, not an
 * engineering guess — see this phase's own report for the explicit
 * STOP_CONDITION. This placeholder is honest about its own status rather
 * than presenting invented legal text as authoritative.
 *
 * Legal/Compliance Technical Completion (Pre-Phase-31 pass) — the version/
 * effective-date line below is real, sourced from `legal_documents` (never
 * hardcoded), so a version bump by an admin is immediately visible here.
 */
export default async function PrivacyPolicyPage() {
  const versions = await getPublicLegalDocumentVersions();
  const current = versions.find((v) => v.documentType === "privacy");

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 px-6 py-24">
      <h1 className="font-heading text-3xl font-bold">Privacy Policy</h1>
      {current && (
        <p className="text-muted-foreground/70 text-xs">
          Version {current.version} — effective {new Date(current.effectiveDate).toLocaleDateString()}
        </p>
      )}
      <p className="text-muted-foreground leading-relaxed">
        Wavjor&apos;s privacy policy is being finalized ahead of public launch. It will describe
        what data we collect, how it&apos;s used, who it&apos;s shared with, and the choices you
        have over it.
      </p>
      <p className="text-muted-foreground leading-relaxed">
        A contact address for privacy questions will be published here alongside the finished
        policy.
      </p>
    </div>
  );
}
