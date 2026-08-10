import "server-only";
import { deriveNotificationCandidates } from "@/features/background-intelligence/notification-policy";
import type { BackgroundNotificationRepository } from "@/features/background-intelligence/notification-store";
import type { BackgroundIntelligenceItem } from "@/features/background-intelligence/types";

/**
 * Phase 4/5 — deterministic notification materialization. Runs from the
 * background orchestration pipeline (`background-orchestration/
 * persistence.ts`), right after a successful Signal/Radar evaluation —
 * NEVER as a side effect of a Dashboard read. Reuses the existing
 * `notifications`/`alert_rules` tables via `notification-store.ts`'s
 * repository port — no parallel notification system, no new engine.
 *
 * Dedup + spam prevention reuses the EXACT same `alert_rules`-based
 * edge-trigger pattern `features/alerts/trigger-engine.ts`'s
 * `runPersonalAlertCheckForSession()` already established for
 * AI-detected (non-user-configured) conditions:
 * - `alertName` (`background-intelligence:<sourceItemId>`) is a stable
 *   identity built from the frozen engines' own stable per-entity id
 *   (`signalId`/`radarSituationId`) — the same real signal/situation
 *   always maps to the same rule, evaluation after evaluation.
 * - A rule's `condition_met` is the false→true edge that gates a new
 *   notification: newly-eligible → create rule + notify; still eligible
 *   from before → no-op (this is what stops the same event from spamming
 *   a notification every 5-minute tick); no longer eligible (resolved,
 *   weakened, evidence degraded) → reset to false, so a genuine later
 *   re-escalation can notify again.
 */

export type MaterializeBackgroundIntelligenceNotificationsResult = {
  notificationsCreated: number;
  rulesReset: number;
  skippedReason: "ai-signal-alerts-disabled" | null;
};

function alertNameFor(sourceItemId: string): string {
  return `background-intelligence:${sourceItemId}`;
}

export async function materializeBackgroundIntelligenceNotifications(params: {
  repository: BackgroundNotificationRepository;
  userId: string;
  items: BackgroundIntelligenceItem[];
}): Promise<MaterializeBackgroundIntelligenceNotificationsResult> {
  const { repository, userId, items } = params;

  const aiSignalAlertsEnabled = await repository.isAiSignalAlertsEnabled(userId);
  if (!aiSignalAlertsEnabled) {
    return { notificationsCreated: 0, rulesReset: 0, skippedReason: "ai-signal-alerts-disabled" };
  }

  const candidatesByAlertName = new Map(
    deriveNotificationCandidates(items).map((candidate) => [
      alertNameFor(candidate.sourceItemId),
      candidate,
    ]),
  );

  const existingRules = await repository.listRules(userId);
  const existingByAlertName = new Map(existingRules.map((rule) => [rule.alertName, rule]));

  let notificationsCreated = 0;
  let rulesReset = 0;

  for (const [alertName, candidate] of candidatesByAlertName) {
    const existing = existingByAlertName.get(alertName);

    if (!existing) {
      const ruleId = await repository.createRule({
        userId,
        alertName,
        targetLabel: candidate.title,
        metricLabel: candidate.message,
        symbol: candidate.symbol,
      });
      await repository.insertNotification({
        userId,
        ruleId,
        title: candidate.title,
        message: candidate.message,
        symbol: candidate.symbol,
      });
      await repository.setConditionMet(ruleId, true);
      notificationsCreated++;
      continue;
    }

    if (!existing.conditionMet) {
      await repository.insertNotification({
        userId,
        ruleId: existing.id,
        title: candidate.title,
        message: candidate.message,
        symbol: candidate.symbol,
      });
      await repository.setConditionMet(existing.id, true);
      notificationsCreated++;
    }
    // else: already notified and still eligible — no-op, this is the spam guard.
  }

  for (const rule of existingRules) {
    if (rule.conditionMet && !candidatesByAlertName.has(rule.alertName)) {
      await repository.setConditionMet(rule.id, false);
      rulesReset++;
    }
  }

  return { notificationsCreated, rulesReset, skippedReason: null };
}
