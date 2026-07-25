import { Badge } from "@/components/ui/badge";
import { MobileNav } from "@/components/layout/mobile-nav";
import { UserMenu } from "@/components/layout/user-menu";
import { isDevPreviewEnabled } from "@/lib/dev-preview";

export function AppTopbar({ email }: { email: string }) {
  return (
    <header className="bg-background/85 sticky top-0 z-10 flex h-16 items-center justify-between border-b px-4 backdrop-blur-md md:px-6">
      <div className="flex items-center gap-3">
        <MobileNav />
        {isDevPreviewEnabled && (
          <Badge variant="outline" className="border-primary/30 text-primary">
            Preview mode — no live data
          </Badge>
        )}
      </div>
      <div className="flex flex-1 items-center justify-end">
        <UserMenu email={email} />
      </div>
    </header>
  );
}
