import { create } from "zustand";
import { persist } from "zustand/middleware";

type UIStore = {
  isMobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
  isSidebarCollapsed: boolean;
  toggleSidebarCollapsed: () => void;
  isSearchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  timezone: string;
  setTimezone: (timezone: string) => void;
};

export const useUIStore = create<UIStore>()(
  persist(
    (set) => ({
      isMobileNavOpen: false,
      setMobileNavOpen: (open) => set({ isMobileNavOpen: open }),
      isSidebarCollapsed: false,
      toggleSidebarCollapsed: () =>
        set((state) => ({ isSidebarCollapsed: !state.isSidebarCollapsed })),
      isSearchOpen: false,
      setSearchOpen: (open) => set({ isSearchOpen: open }),
      timezone: "UTC",
      setTimezone: (timezone) => set({ timezone }),
    }),
    {
      name: "wavjor-ui",
      partialize: (state) => ({
        isSidebarCollapsed: state.isSidebarCollapsed,
        timezone: state.timezone,
      }),
    },
  ),
);
