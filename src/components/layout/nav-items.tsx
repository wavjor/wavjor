import {
  BrainCircuit,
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
 * Portfolio / Assets / History / Settings. News, AI Analysis Engine, and
 * Smart Alerts are real, still-functioning routes that are deliberately no
 * longer part of that primary set (per the rebuild spec, only those 6 may
 * remain independent primary nav items) — they stay reachable at the bottom
 * of the desktop sidebar and inside the mobile "More" sheet rather than
 * being removed, so no working feature or deep link is orphaned.
 * `MOBILE_PRIMARY_HREFS` (the 4 the bottom bar always shows) is the first 4
 * of the primary 6; the remaining primary 2 plus all secondary items live
 * under "More" on mobile.
 */
export const navItems: NavItem[] = [
  { label: "Today", labelKey: "today", href: "/today", icon: Sunrise },
  { label: "Radar", labelKey: "radar", href: "/radar", icon: Radar },
  { label: "Portfolio", labelKey: "portfolio", href: "/portfolio", icon: PieChart },
  { label: "Assets", labelKey: "assetExplorer", href: "/assets", icon: Compass },
  { label: "History", labelKey: "history", href: "/history", icon: History },
  { label: "Settings", labelKey: "settings", href: "/settings", icon: Settings },
  { label: "News", labelKey: "news", href: "/news", icon: Newspaper },
  {
    label: "AI Analysis Engine",
    labelKey: "aiAnalysisEngine",
    href: "/ai-analysis",
    icon: BrainCircuit,
  },
  { label: "Smart Alerts", labelKey: "smartAlerts", href: "/alerts", icon: Bell },
];

export const MOBILE_PRIMARY_HREFS = ["/today", "/radar", "/portfolio", "/assets"];
