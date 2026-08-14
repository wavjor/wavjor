"use client";

import { useRouter } from "next/navigation";
import { Bell, TrendingDown, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { NotificationBadge } from "@/components/ui/notification-badge";
import { cn, formatRelativeTime } from "@/lib/utils";
import { useNotificationsStore } from "@/stores/notifications-store";
import { markAllNotificationsRead, markNotificationRead } from "@/features/notifications/actions";
import { deriveNotificationDirection, type AppNotification } from "@/lib/mock-notifications-data";

const DIRECTION_ICON = {
  up: { Icon: TrendingUp, className: "text-gain" },
  down: { Icon: TrendingDown, className: "text-loss" },
  neutral: { Icon: Bell, className: "text-muted-foreground" },
} as const;

/**
 * Smart Alerts V2 Phase 42 — severity display: Critical/High deserve
 * prominence, everything else (including every non-`smart_alert`
 * notification, which has no severity at all) renders with no visible
 * severity label at all. Deliberately no MEDIUM/LOW badge — a smart_alert
 * row only ever reaches this table when it already cleared the
 * notification-eligibility bar (`smart-alerts/service.ts` never persists an
 * ACTIVITY_ONLY-level alert), so a visible label here is reserved for the
 * genuinely urgent tier, not every row.
 */
const SEVERITY_LABEL: Partial<Record<NonNullable<AppNotification["severity"]>, string>> = {
  CRITICAL: "Critical",
  HIGH: "High",
};

/**
 * Real notifications from the `notifications` table (hydrated by
 * `AppDataHydrator`, written by `features/alerts/trigger-engine.ts` when a
 * price alert first fires) — no client-only/fake entries. Mark-as-read
 * always persists to Supabase first, then updates the local store; a
 * failure toasts instead of silently leaving the UI out of sync with the
 * database.
 */
export function NotificationsMenu() {
  const router = useRouter();
  const notifications = useNotificationsStore((state) => state.notifications);
  const markRead = useNotificationsStore((state) => state.markRead);
  const markAllRead = useNotificationsStore((state) => state.markAllRead);
  const unreadCount = notifications.filter((notification) => !notification.read).length;

  async function handleMarkAllRead() {
    const result = await markAllNotificationsRead();
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    markAllRead();
  }

  async function handleSelect(notification: AppNotification) {
    if (!notification.read) {
      const result = await markNotificationRead({ id: notification.id });
      if ("error" in result) {
        toast.error(result.error);
      } else {
        markRead(notification.id);
      }
    }

    if (notification.symbol) {
      router.push(`/assets/${notification.symbol}`);
    } else if (notification.alertRuleId) {
      router.push("/alerts");
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
            className="relative"
          />
        }
      >
        <Bell className="size-4" aria-hidden="true" />
        <NotificationBadge count={unreadCount} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <div className="flex items-center justify-between gap-2 px-1.5 py-1">
          <DropdownMenuLabel className="p-0">Notifications</DropdownMenuLabel>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="text-primary text-xs font-medium hover:underline"
            >
              Mark all as read
            </button>
          )}
        </div>
        {notifications.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="No notifications yet"
            description="We'll let you know when there's something new."
          />
        ) : (
          <>
            <DropdownMenuSeparator />
            <div className="flex max-h-80 flex-col gap-0.5 overflow-y-auto">
              {notifications.map((notification) => {
                const { Icon, className: directionClassName } =
                  DIRECTION_ICON[deriveNotificationDirection(notification)];
                return (
                  <DropdownMenuItem
                    key={notification.id}
                    onClick={() => handleSelect(notification)}
                    className="flex-col items-start gap-0.5 py-2"
                  >
                    <div className="flex w-full items-start gap-2">
                      <span
                        className={cn(
                          "bg-primary mt-1.5 size-1.5 shrink-0 rounded-full",
                          notification.read && "opacity-0",
                        )}
                        aria-hidden="true"
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <div className="flex items-center gap-1.5">
                          <Icon
                            className={cn("size-3 shrink-0", directionClassName)}
                            aria-hidden="true"
                          />
                          <p
                            className={cn(
                              "truncate text-sm",
                              notification.read ? "text-muted-foreground" : "font-semibold",
                            )}
                          >
                            {notification.title}
                          </p>
                          {notification.severity && SEVERITY_LABEL[notification.severity] && (
                            <span
                              className={cn(
                                "shrink-0 text-[10px] font-semibold tracking-wide uppercase",
                                notification.severity === "CRITICAL" ? "text-loss" : "text-gold",
                              )}
                            >
                              {SEVERITY_LABEL[notification.severity]}
                            </span>
                          )}
                        </div>
                        <p className="text-muted-foreground line-clamp-2 text-xs leading-relaxed">
                          {notification.message}
                        </p>
                        <span className="text-muted-foreground/70 text-[10px]">
                          {formatRelativeTime(notification.createdAt)}
                        </span>
                      </div>
                    </div>
                  </DropdownMenuItem>
                );
              })}
            </div>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
