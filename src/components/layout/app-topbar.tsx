import { MobileNav } from "@/components/layout/mobile-nav";
import { UserMenu } from "@/components/layout/user-menu";

export function AppTopbar({ email }: { email: string }) {
  return (
    <header className="bg-background flex h-14 items-center justify-between border-b px-4">
      <MobileNav />
      <div className="flex flex-1 items-center justify-end">
        <UserMenu email={email} />
      </div>
    </header>
  );
}
