import { Badge } from "@/components/ui/badge";
import { MobileNav } from "@/components/layout/mobile-nav";
import { GlobalSearch } from "@/components/layout/global-search";
import { NotificationsMenu } from "@/components/layout/notifications-menu";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { UserMenu } from "@/components/layout/user-menu";

/**
 * `isPreview` is decided once, server-side, by `resolveSession()` — never
 * just "is the dev-preview flag on," since a real logged-in user should
 * never see this badge even if `NEXT_PUBLIC_DEV_PREVIEW=true` is left set.
 */
export function AppTopbar({
  email,
  avatarUrl = null,
  isPreview,
  isAdmin = false,
}: {
  email: string;
  avatarUrl?: string | null;
  isPreview: boolean;
  isAdmin?: boolean;
}) {
  return (
    <header className="bg-background/85 sticky top-0 z-10 flex h-16 items-center justify-between gap-4 border-b px-4 backdrop-blur-md md:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <MobileNav isAdmin={isAdmin} />
        {isPreview && (
          <Badge variant="outline" className="border-primary/30 text-primary hidden sm:inline-flex">
            Preview mode — no live data
          </Badge>
        )}
      </div>
      <div className="flex flex-1 items-center justify-end gap-1.5">
        <GlobalSearch />
        <ThemeToggle />
        <NotificationsMenu />
        <UserMenu email={email} avatarUrl={avatarUrl} />
      </div>
    </header>
  );
}
