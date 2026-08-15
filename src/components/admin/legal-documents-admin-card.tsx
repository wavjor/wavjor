"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { setLegalDocumentVersionAdmin } from "@/features/legal/actions";
import { LEGAL_DOCUMENT_TYPES, type LegalDocumentType, type LegalDocumentVersion } from "@/features/legal/types";

const DOCUMENT_LABEL: Record<LegalDocumentType, string> = {
  privacy: "Privacy Policy",
  terms: "Terms of Service",
  cookies: "Cookie Preferences",
};

/**
 * Legal/Compliance Technical Completion (Pre-Phase-31 pass) — "admin
 * visibility for current legal versions" + the write path that makes a
 * version bump (and therefore `needsReconsent()`) real. Deliberately does
 * NOT accept document body text here — only a version label + effective
 * date, exactly matching `legal_documents`' own "pointer only, never the
 * prose" design (see that migration's doc comment). Publishing new legal
 * COPY still happens in the app's own `/privacy`/`/terms` page source,
 * reviewed and merged like any other code change — this only records
 * WHICH version is now current.
 */
export function LegalDocumentsAdminCard({
  versions,
  isSuperAdmin,
}: {
  versions: LegalDocumentVersion[];
  isSuperAdmin: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [documentType, setDocumentType] = useState<LegalDocumentType>("privacy");
  const [version, setVersion] = useState("");
  const [effectiveDate, setEffectiveDate] = useState(() => new Date().toISOString().slice(0, 10));

  const versionByType = new Map(versions.map((v) => [v.documentType, v]));

  function handleSubmit() {
    if (!version.trim()) {
      toast.error("Enter a version label.");
      return;
    }
    startTransition(async () => {
      const result = await setLegalDocumentVersionAdmin({ documentType, version: version.trim(), effectiveDate });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(`${DOCUMENT_LABEL[documentType]} is now v${version.trim()}.`);
      setVersion("");
    });
  }

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle>Legal document versions</CardTitle>
        <CardDescription>
          The version pointer only — real policy text still lives in the app&apos;s own /privacy and
          /terms pages, reviewed like any code change.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ul className="flex flex-col gap-1.5">
          {LEGAL_DOCUMENT_TYPES.map((type) => {
            const current = versionByType.get(type);
            return (
              <li key={type} className="flex items-center justify-between gap-2 text-sm">
                <span className="text-foreground/85">{DOCUMENT_LABEL[type]}</span>
                <span className="text-muted-foreground text-xs">
                  {current ? `v${current.version} — effective ${current.effectiveDate}` : "No version published"}
                </span>
              </li>
            );
          })}
        </ul>

        {isSuperAdmin && (
          <div className="border-border/50 flex flex-wrap items-end gap-2 border-t pt-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="legalDocType" className="text-xs">
                Document
              </Label>
              <Select value={documentType} onValueChange={(v) => v && setDocumentType(v as LegalDocumentType)}>
                <SelectTrigger id="legalDocType" className="w-40">
                  <SelectValue>{(v: LegalDocumentType) => DOCUMENT_LABEL[v]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {LEGAL_DOCUMENT_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {DOCUMENT_LABEL[type]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="legalVersion" className="text-xs">
                Version
              </Label>
              <Input
                id="legalVersion"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="v1"
                className="w-24"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="legalEffectiveDate" className="text-xs">
                Effective date
              </Label>
              <Input
                id="legalEffectiveDate"
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="w-36"
              />
            </div>
            <Button type="button" size="sm" onClick={handleSubmit} disabled={isPending}>
              {isPending ? "Saving..." : "Publish version"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
