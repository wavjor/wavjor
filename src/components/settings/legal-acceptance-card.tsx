import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { UserLegalAcceptanceStatus } from "@/features/legal/types";
import { formatRelativeTime } from "@/lib/utils";

const DOCUMENT_LABEL: Record<UserLegalAcceptanceStatus["documentType"], string> = {
  privacy: "Privacy Policy",
  terms: "Terms of Service",
  cookies: "Cookie Preferences",
};
const DOCUMENT_HREF: Record<UserLegalAcceptanceStatus["documentType"], string> = {
  privacy: "/privacy",
  terms: "/terms",
  cookies: "/privacy",
};

/**
 * Legal/Compliance Technical Completion (Pre-Phase-31 pass) — "Settings
 * area where user can see accepted versions." Read-only: re-accepting a
 * newer version isn't wired to a button here yet (see LEGAL_HANDOFF.md's
 * re-consent note) — this exposes the real state so the mechanism is
 * visible/auditable end to end, even before a blocking re-consent flow
 * exists.
 */
export function LegalAcceptanceCard({ statuses }: { statuses: UserLegalAcceptanceStatus[] }) {
  const relevant = statuses.filter((s) => s.currentVersion !== null || s.acceptedVersion !== null);
  if (relevant.length === 0) return null;

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle>Legal</CardTitle>
        <CardDescription>What you&apos;ve acknowledged, and the current version of each document.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {relevant.map((status) => {
          const needsReconsent =
            status.currentVersion !== null && status.acceptedVersion !== status.currentVersion;
          return (
            <div key={status.documentType} className="flex items-center justify-between gap-2 text-sm">
              <Link
                href={DOCUMENT_HREF[status.documentType]}
                className="text-foreground/85 hover:text-foreground underline underline-offset-4"
              >
                {DOCUMENT_LABEL[status.documentType]}
              </Link>
              <span className="flex items-center gap-1.5">
                {needsReconsent && (
                  <Badge variant="loss" className="text-[10px]">
                    Updated
                  </Badge>
                )}
                <span className="text-muted-foreground text-xs">
                  {status.acceptedVersion
                    ? `Accepted v${status.acceptedVersion}${status.acceptedAt ? ` · ${formatRelativeTime(status.acceptedAt)}` : ""}`
                    : "Not yet accepted"}
                </span>
              </span>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
