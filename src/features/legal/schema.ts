import { z } from "zod";
import { LEGAL_DOCUMENT_TYPES } from "@/features/legal/types";

export const recordLegalAcceptanceSchema = z.object({
  documentType: z.enum(LEGAL_DOCUMENT_TYPES as [string, ...string[]]),
  version: z.string().min(1),
});
export type RecordLegalAcceptanceInput = z.infer<typeof recordLegalAcceptanceSchema>;

export const setLegalDocumentVersionSchema = z.object({
  documentType: z.enum(LEGAL_DOCUMENT_TYPES as [string, ...string[]]),
  version: z.string().min(1).max(50),
  effectiveDate: z.string().min(1),
});
export type SetLegalDocumentVersionInput = z.infer<typeof setLegalDocumentVersionSchema>;
