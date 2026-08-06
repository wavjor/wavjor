import { describe, expect, it } from "vitest";
import { MISSING_EVIDENCE_SOURCE_CLASSES } from "@/features/research-engine/types";
import type { MissingEvidenceType } from "@/features/intelligence-engine/brain/types";

describe("MISSING_EVIDENCE_SOURCE_CLASSES", () => {
  it("maps every real MissingEvidenceType to at least one non-empty source class family", () => {
    const allTypes: MissingEvidenceType[] = ["news", "macro", "earnings-event", "sector-breadth"];
    for (const type of allTypes) {
      expect(MISSING_EVIDENCE_SOURCE_CLASSES[type]).toBeDefined();
      expect(MISSING_EVIDENCE_SOURCE_CLASSES[type].length).toBeGreaterThan(0);
    }
  });

  it("maps earnings-event to official/primary source classes, not just news", () => {
    expect(MISSING_EVIDENCE_SOURCE_CLASSES["earnings-event"]).toEqual(
      expect.arrayContaining(["official-earnings", "earnings-call-transcript", "company-ir"]),
    );
  });

  it("maps macro to government/central-bank classes, never social-weak-signal", () => {
    expect(MISSING_EVIDENCE_SOURCE_CLASSES.macro).toEqual(
      expect.arrayContaining(["government-macro", "central-bank"]),
    );
    expect(MISSING_EVIDENCE_SOURCE_CLASSES.macro).not.toContain("social-weak-signal");
  });
});
