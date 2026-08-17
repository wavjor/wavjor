import { useTranslations } from "next-intl";
import type { HumanActionPresentation } from "@/features/human-action-engine/presentation";

/**
 * Locale-Aware Decision Presentation V1 — the shared, locale-aware
 * equivalent of `buildConfidenceDisplay` (human-action-engine/
 * presentation.ts), used identically by every surface that renders a
 * `HumanActionPresentation` (Opportunities, Wavjor Radar, the Intelligence
 * Drawer). Renders from the raw `confidence` band enum via already-resolved
 * translators instead of consuming that helper's pre-baked English string —
 * same exact critical-override / percent logic, just locale-aware.
 */
export function confidenceText(
  humanAction: HumanActionPresentation,
  t: ReturnType<typeof useTranslations>,
  tBand: ReturnType<typeof useTranslations>,
): string {
  if (humanAction.confidencePercent <= 0) {
    return humanAction.isCriticalOverride ? t("criticalOverride") : t("confidenceUnavailable");
  }
  return t("confidenceWithPercent", { label: tBand(humanAction.confidence), percent: humanAction.confidencePercent });
}
