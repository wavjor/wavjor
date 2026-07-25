"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { navItems } from "@/components/layout/nav-items";
import { WavjorMark } from "@/components/shared/wavjor-mark";

export function AppSidebar() {
  const pathname = usePathname();

  return (
    <aside className="border-sidebar-border bg-sidebar hidden w-60 shrink-0 flex-col border-r md:flex">
      <div className="border-sidebar-border flex h-16 items-center gap-2 border-b px-5">
        <Link href="/dashboard" className="text-sidebar-foreground flex items-center gap-2">
          <WavjorMark className="text-primary size-5" />
          <span className="font-serif text-xl tracking-tight">Wavjor</span>
        </Link>
      </div>
      <nav className="flex flex-1 flex-col gap-0.5 p-3">
        {navItems.map((item) => {
          const isActive = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground relative flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                isActive && "bg-sidebar-accent text-sidebar-accent-foreground",
              )}
            >
              {isActive && (
                <span className="bg-primary absolute top-1/2 left-0 h-4 w-0.5 -translate-y-1/2 rounded-full" />
              )}
              <item.icon className="size-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
