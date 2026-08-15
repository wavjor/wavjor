"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Flag, FlaskConical, LayoutDashboard, ShieldCheck, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import type { PanelAdminRole } from "@/lib/admin/guard";

const tabs: Array<{ label: string; href: string; icon: LucideIcon }> = [
  { label: "Overview", href: "/admin", icon: LayoutDashboard },
  { label: "Users & Subscriptions", href: "/admin/users", icon: Users },
  { label: "Feature Flags", href: "/admin/feature-flags", icon: Flag },
  { label: "Research Lab", href: "/admin/research", icon: FlaskConical },
];

/** Client shell (tab nav needs `usePathname`) wrapped around the Server Component–guarded `/admin` layout. */
export function AdminShell({
  adminRole,
  children,
}: {
  adminRole: PanelAdminRole;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Admin Panel"
        description="System metrics, subscription distribution, and user management."
        action={
          <Badge variant={adminRole === "super_admin" ? "ai" : "outline"} className="gap-1">
            <ShieldCheck className="size-3" aria-hidden="true" />
            {adminRole === "super_admin" ? "Super Admin" : "Admin"}
          </Badge>
        }
      />
      <nav className="bg-muted inline-flex w-fit flex-wrap items-center gap-1 rounded-lg p-1">
        {tabs.map((tab) => {
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={cn(
                "text-foreground/70 hover:text-foreground inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-all",
                active && "bg-card text-foreground shadow-sm",
              )}
            >
              <tab.icon className="size-3.5 shrink-0" aria-hidden="true" />
              {tab.label}
            </Link>
          );
        })}
      </nav>
      {children}
    </div>
  );
}
