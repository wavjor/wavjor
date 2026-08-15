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
  label: string;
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
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Opportunities", href: "/opportunities", icon: Telescope },
  { label: "Portfolio", href: "/portfolio", icon: PieChart },
  { label: "Activity", href: "/activity", icon: History },
  { label: "Asset Explorer", href: "/assets", icon: Compass },
  { label: "Watchlist", href: "/watchlist", icon: Eye },
  { label: "News", href: "/news", icon: Newspaper },
  { label: "AI Analysis Engine", href: "/ai-analysis", icon: BrainCircuit },
  { label: "Smart Alerts", href: "/alerts", icon: Bell },
  { label: "Settings", href: "/settings", icon: Settings },
];

export const MOBILE_PRIMARY_HREFS = ["/dashboard", "/opportunities", "/portfolio", "/activity"];
