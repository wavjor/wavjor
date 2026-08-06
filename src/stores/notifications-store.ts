import { create } from "zustand";
import type { AppNotification } from "@/lib/mock-notifications-data";

/**
 * No `persist` middleware — real persistence goes through Supabase
 * (`notifications`, via `features/notifications/actions.ts`), hydrated once
 * per session from `(app)/layout.tsx`, same pattern as the other stores.
 * `markRead`/`markAllRead` stay local-only mutators; the calling component
 * persists first and only calls them on success.
 */
type NotificationsStore = {
  notifications: AppNotification[];
  setNotifications: (notifications: AppNotification[]) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
};

export const useNotificationsStore = create<NotificationsStore>((set) => ({
  notifications: [],
  setNotifications: (notifications) => set({ notifications }),
  markRead: (id) =>
    set((state) => ({
      notifications: state.notifications.map((notification) =>
        notification.id === id ? { ...notification, read: true } : notification,
      ),
    })),
  markAllRead: () =>
    set((state) => ({
      notifications: state.notifications.map((notification) => ({ ...notification, read: true })),
    })),
}));
