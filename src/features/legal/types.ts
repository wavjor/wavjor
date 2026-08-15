import type { LegalDocumentType } from "@/types/database.types";

export type { LegalDocumentType };

export const LEGAL_DOCUMENT_TYPES: LegalDocumentType[] = ["privacy", "terms", "cookies"];

/** The CURRENT version pointer for one document type — never the body text itself (see legal_documents' own migration comment). */
export type LegalDocumentVersion = {
  documentType: LegalDocumentType;
  version: string;
  effectiveDate: string;
};

/** What a user last acknowledged for one document type, alongside the current version — lets a caller compute `needsReconsent` without a second query. */
export type UserLegalAcceptanceStatus = {
  documentType: LegalDocumentType;
  currentVersion: string | null;
  acceptedVersion: string | null;
  acceptedAt: string | null;
};
