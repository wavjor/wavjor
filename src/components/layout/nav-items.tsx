import {
  Bell,
  Compass,
  History,
  Newspaper,
  PieChart,
  Radar,
  Settings,
  Sunrise,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  /** English fallback/default — also what `global-search.tsx` indexes against when no translation is loaded. */
  label: string;
  /** Key into the `nav` message namespace (`messages/{locale}.json`) — every display consumer resolves the visible label through this, never `label` directly, so Sidebar/Bottom Nav/Global Search can never show a different language than the rest of the app. */
  labelKey: string;
  href: string;
  icon: LucideIcon;
  comingSoon?: boolean;
};

/**
 * Navigation Migration V1 (Phase 8) — the first 6 entries are the final
 * primary navigation, in the exact required order: Today / Radar /
 * Portfolio / Assets / History / Settings. News and Smart Alerts are real,
 * still-functioning routes that are deliberately no longer part of that
 * primary set (per the rebuild spec, only those 6 may remain independent
 * primary nav items) — they stay reachable, visually secondary, at the
 * bottom of the desktop sidebar and inside the mobile "More" sheet rather
 * than being removed, so no working feature or deep link is orphaned.
 * `PRIMARY_NAV_COUNT` is what `nav-list.tsx` uses to draw the primary/
 * secondary divider. `MOBILE_PRIMARY_HREFS` (the 4 the bottom bar always
 * shows) is the first 4 of the primary 6; the remaining primary 2 plus all
 * secondary items live under "More" on mobile.
 *
 * Product Shell / Legacy Cleanup Pass — "AI Analysis Engine" is fully
 * retired as a user-facing surface (not merely demoted to secondary): its
 * route now redirects to `/today` (see `(app)/ai-analysis/page.tsx`), so it
 * has no nav entry at all, primary or secondary. The underlying
 * `features/ai-analysis/` AI-provider layer is untouched and still the only
 * place any AI provider is called from.
 */
export const navItems: NavItem[] = [
  { label: "Today", labelKey: "today", href: "/today", icon: Sunrise },
  { label: "Radar", labelKey: "radar", href: "/radar", icon: Radar },
  { label: "Portfolio", labelKey: "portfolio", href: "/portfolio", icon: PieChart },
  { label: "Assets", labelKey: "assetExplorer", href: "/assets", icon: Compass },
  { label: "History", labelKey: "history", href: "/history", icon: History },
  { label: "Settings", labelKey: "settings", href: "/settings", icon: Settings },
  { label: "News", labelKey: "news", href: "/news", icon: Newspaper },
  { label: "Smart Alerts", labelKey: "smartAlerts", href: "/alerts", icon: Bell },
];

/** The exact approved primary set is `navItems.slice(0, PRIMARY_NAV_COUNT)`. */
export const PRIMARY_NAV_COUNT = 6;

export const MOBILE_PRIMARY_HREFS = ["/today", "/radar", "/portfolio", "/assets"];
