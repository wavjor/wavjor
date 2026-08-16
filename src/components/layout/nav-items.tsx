import {
  BrainCircuit,
  Bell,
  Compass,
  Eye,
  History,
  LayoutDashboard,
  Newspaper,
  PieChart,
  Settings,
  Telescope,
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
 * Final Design Implementation Pass — `primary` marks the 4 destinations the
 * mobile bottom nav always shows (Dashboard/Opportunities/Portfolio/
 * Activity); everything else lives under "More" on mobile and in the full
 * list on desktop. Order here is the desktop sidebar's own order.
 */
export const navItems: NavItem[] = [
  { label: "Dashboard", labelKey: "dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Opportunities", labelKey: "opportunities", href: "/opportunities", icon: Telescope },
  { label: "Portfolio", labelKey: "portfolio", href: "/portfolio", icon: PieChart },
  { label: "Activity", labelKey: "activity", href: "/activity", icon: History },
  { label: "Asset Explorer", labelKey: "assetExplorer", href: "/assets", icon: Compass },
  { label: "Watchlist", labelKey: "watchlist", href: "/watchlist", icon: Eye },
  { label: "News", labelKey: "news", href: "/news", icon: Newspaper },
  { label: "AI Analysis Engine", labelKey: "aiAnalysisEngine", href: "/ai-analysis", icon: BrainCircuit },
  { label: "Smart Alerts", labelKey: "smartAlerts", href: "/alerts", icon: Bell },
  { label: "Settings", labelKey: "settings", href: "/settings", icon: Settings },
];

export const MOBILE_PRIMARY_HREFS = ["/dashboard", "/opportunities", "/portfolio", "/activity"];
