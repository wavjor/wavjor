import { Badge } from "@/components/ui/badge";
import { MobileNav } from "@/components/layout/mobile-nav";
import { UserMenu } from "@/components/layout/user-menu";
import { isDevPreviewEnabled } from "@/lib/dev-preview";

export function AppTopbar({ email }: { email: string }) {
  return (
    <header className="bg-background flex h-14 items-center justify-between border-b px-4">
      <div className="flex items-center gap-3">
        <MobileNav />
        {isDevPreviewEnabled && <Badge variant="outline">Preview mode — no live data</Badge>}
      </div>
      <div className="flex flex-1 items-center justify-end">
        <UserMenu email={email} />
      </div>
    </header>
  );
}
