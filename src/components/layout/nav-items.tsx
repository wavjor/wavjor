import {
  BrainCircuit,
  Bell,
  Compass,
  Eye,
  LayoutDashboard,
  Newspaper,
  PieChart,
  Settings,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  comingSoon?: boolean;
};

export const navItems: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Asset Explorer", href: "/assets", icon: Compass },
  { label: "Portfolio Tracker", href: "/portfolio", icon: PieChart },
  { label: "Watchlist", href: "/watchlist", icon: Eye },
  { label: "News", href: "/news", icon: Newspaper },
  { label: "AI Analysis Engine", href: "/ai-analysis", icon: BrainCircuit },
  { label: "Smart Alerts", href: "/alerts", icon: Bell },
  { label: "Settings", href: "/settings/profile", icon: Settings },
];
