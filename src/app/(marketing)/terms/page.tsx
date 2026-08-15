import type { Metadata } from "next";
import { getPublicLegalDocumentVersions } from "@/features/legal/actions";

export const metadata: Metadata = { title: "Terms of Service · Wavjor" };

/**
 * Legal/Compliance Infrastructure V1 (Phase 19) — see `privacy/page.tsx`'s
 * doc comment: a real, working page, deliberately not fabricated legal
 * text. Terms of service (liability, disclaimers, arbitration/jurisdiction,
 * acceptable use) require real legal review before publication, especially
 * for a product that analyzes financial data.
 */
export default async function TermsOfServicePage() {
  const versions = await getPublicLegalDocumentVersions();
  const current = versions.find((v) => v.documentType === "terms");

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 px-6 py-24">
      <h1 className="font-heading text-3xl font-bold">Terms of Service</h1>
      {current && (
        <p className="text-muted-foreground/70 text-xs">
          Version {current.version} — effective {new Date(current.effectiveDate).toLocaleDateString()}
        </p>
      )}
      <p className="text-muted-foreground leading-relaxed">
        Wavjor&apos;s terms of service are being finalized ahead of public launch. They will
        cover acceptable use, account responsibilities, and the legal boundaries of the
        analysis Wavjor provides.
      </p>
      <p className="text-muted-foreground leading-relaxed">
        One thing that won&apos;t change: nothing in Wavjor is financial advice. Every AI-
        generated insight is data-driven analysis of your own information, not a
        recommendation, and never a guaranteed outcome.
      </p>
    </div>
  );
}
