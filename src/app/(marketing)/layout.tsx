import Link from "next/link";
import { Button } from "@/components/ui/button";
import { WavjorMark } from "@/components/shared/wavjor-mark";
import { isDevPreviewEnabled } from "@/lib/dev-preview";
import { createClient } from "@/lib/supabase/server";

export default async function MarketingLayout({ children }: { children: React.ReactNode }) {
  const isAuthenticated = isDevPreviewEnabled || (await hasSession());

  return (
    <div className="bg-background flex min-h-svh flex-col">
      <header className="sticky top-0 z-10 border-b backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2">
            <WavjorMark className="text-primary size-5" />
            <span className="font-serif text-xl tracking-tight">Wavjor</span>
          </Link>
          <nav className="flex items-center gap-2">
            {isAuthenticated ? (
              <Button render={<Link href="/dashboard" />}>Dashboard</Button>
            ) : (
              <>
                <Button variant="ghost" render={<Link href="/login" />}>
                  Log in
                </Button>
                <Button render={<Link href="/signup" />}>Get started</Button>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t py-8">
        <div className="text-muted-foreground mx-auto max-w-6xl px-6 text-sm">
          <p>© {new Date().getFullYear()} Wavjor. Not investment, tax, or legal advice.</p>
        </div>
      </footer>
    </div>
  );
}

async function hasSession() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return Boolean(user);
}
