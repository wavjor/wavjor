import type { ActivityCategory } from "@/features/activity/types";
import type { DecisionEventSeverity } from "@/features/decision-tracking/types";
import type { badgeVariants } from "@/components/ui/badge";
import type { VariantProps } from "class-variance-authority";

type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];

/**
 * Final Design Implementation Pass — Activity page's own presentation labels.
 * Purely cosmetic wording over `ActivityEvent.category`/`.severity`, both
 * already-decided fields from `features/activity/mappers.ts` — this file
 * invents no new taxonomy or materiality judgment, only plain-language text.
 */
export const ACTIVITY_CATEGORY_LABEL: Record<ActivityCategory, string> = {
  ACTION_CHANGED: "Decision changed",
  THESIS_STRENGTHENED: "Setup strengthened",
  THESIS_WEAKENED: "Setup weakened",
  THESIS_INVALIDATED: "Setup invalidated",
  THESIS_RECOVERED: "Setup recovered",
  SETUP_CONFIRMED: "Setup confirmed",
  SETUP_RESOLVED: "Setup resolved",
  IMPORTANT_EVIDENCE_CHANGE: "Evidence changed",
  INFORMATIONAL: "Update",
};

/** Only MEDIUM+ ever renders a badge — a LOW-severity row reads as routine, not worth a visual flag (kept quiet per the design spec's "no gratuitous visual noise" direction). */
export const ACTIVITY_SEVERITY_BADGE_VARIANT: Record<DecisionEventSeverity, BadgeVariant> = {
  LOW: "outline",
  MEDIUM: "outline",
  HIGH: "loss",
  CRITICAL: "loss",
};

export const ACTIVITY_SEVERITY_LABEL: Record<DecisionEventSeverity, string> = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  CRITICAL: "Critical",
};
