"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { refreshAlerts } from "@/features/alerts/actions";
import { useAlertsStore } from "@/stores/alerts-store";
import { useNotificationsStore } from "@/stores/notifications-store";

/**
 * Calls the same `runAlertCheckForSession()` the `/alerts` and `/dashboard`
 * pages already run automatically on load — this just lets the user ask
 * for a fresh check without a full page reload. Merges the returned
 * notifications/rule changes straight into the Zustand stores (not a
 * `router.refresh()`/cache revalidation) since those stores aren't backed
 * by Next's page cache.
 */
export function RefreshAlertsButton() {
  const [isPending, startTransition] = useTransition();
  const updateRule = useAlertsStore((state) => state.updateRule);
  const setNotifications = useNotificationsStore((state) => state.setNotifications);

  function handleClick() {
    startTransition(async () => {
      const result = await refreshAlerts();
      if ("error" in result) {
        toast.error(result.error);
        return;
      }

      for (const change of result.updatedRules) {
        updateRule(change.id, {
          conditionMet: change.conditionMet,
          lastTriggered: change.lastTriggered,
          triggeredToday: change.triggeredToday,
        });
      }

      if (result.newNotifications.length > 0) {
        const current = useNotificationsStore.getState().notifications;
        setNotifications([...result.newNotifications, ...current]);
      }

      toast.success(
        result.newNotifications.length > 0
          ? `${result.newNotifications.length} alert${result.newNotifications.length === 1 ? "" : "s"} triggered.`
          : "Alerts are up to date.",
      );
    });
  }

  return (
    <Button variant="outline" onClick={handleClick} disabled={isPending}>
      <RefreshCw className={cn("size-4", isPending && "animate-spin")} aria-hidden="true" />
      {isPending ? "Checking..." : "Refresh"}
    </Button>
  );
}
