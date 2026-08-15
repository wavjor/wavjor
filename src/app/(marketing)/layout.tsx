import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { WavjorLogo } from "@/components/brand";
import { MarketingMobileNav } from "@/components/marketing/marketing-mobile-nav";

type NavLink = { label: string; href: string; badge?: boolean };

const NAV_LINKS: NavLink[] = [
  { label: "Features", href: "#features" },
  { label: "AI Engine", href: "#ai-engine", badge: true },
  { label: "Pricing", href: "#pricing" },
];

/**
 * Deliberately not auth-aware anymore — no Dashboard/Login branching, no
 * server-side session check. Pre-launch, the marketing page has exactly one
 * real action (Get Early Access -> /signup); everything else is
 * illustrative until auth is fully wired end-to-end.
 */
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-background flex min-h-svh flex-col">
      {/* Mobile/Accessibility/Trust V1 (Phase 13) — same "Bypass Blocks"
          pattern as the authenticated shell; see that layout's comment. */}
      <a
        href="#main-content"
        className="bg-background text-foreground sr-only rounded-md border px-4 py-2 text-sm font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus-visible:ring-2 focus-visible:outline-none"
      >
        Skip to main content
      </a>
      <header className="sticky top-4 z-50 px-4">
        <div className="border-border/40 bg-background/40 mx-auto flex h-14 max-w-5xl items-center gap-4 rounded-full border px-6 shadow-2xl shadow-black/20 backdrop-blur-xl">
          <WavjorLogo href="/" size="lg" animateIn />
          <nav className="hidden flex-1 items-center justify-center gap-1 md:flex">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-muted-foreground hover:text-foreground hover:bg-foreground/5 inline-flex items-center rounded-full px-3 py-1.5 text-sm font-medium transition-colors duration-200"
              >
                {link.label}
                {link.badge && (
                  <Badge variant="ai" className="ml-1.5 h-4 px-1.5 text-[10px]">
                    PRO
                  </Badge>
                )}
              </a>
            ))}
          </nav>
          <MarketingMobileNav links={NAV_LINKS} />
          <div className="group relative ml-auto shrink-0 md:ml-0">
            <span
              aria-hidden="true"
              className="from-gold animate-glow-pulse pointer-events-none absolute -inset-1 rounded-full bg-linear-to-r to-[color-mix(in_oklch,var(--gold)_80%,white)] opacity-40 blur-md transition-opacity duration-500 group-hover:opacity-80"
            />
            <Button
              render={<Link href="/signup" />}
              className="from-gold to-gold text-gold-foreground relative overflow-hidden bg-linear-to-r via-[color-mix(in_oklch,var(--gold)_85%,white)] font-semibold shadow-lg transition-transform duration-300 hover:scale-[1.03] active:scale-[0.98]"
            >
              <span
                aria-hidden="true"
                className="animate-shimmer-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-linear-to-r from-transparent via-white/50 to-transparent"
              />
              <span className="relative">Get Early Access</span>
            </Button>
          </div>
        </div>
      </header>
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <footer className="border-t py-8">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2">
            <WavjorLogo size="md" />
            <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs font-medium">
              <span className="relative flex size-1.5">
                <span
                  className="bg-gain/60 animate-glow-pulse absolute inset-0 rounded-full blur-[2px]"
                  aria-hidden="true"
                />
                <span className="bg-gain relative inline-flex size-1.5 rounded-full" />
              </span>
              All systems operational
            </span>
          </div>

          <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="text-muted-foreground flex flex-col gap-2 text-xs sm:items-end">
            <span className="flex gap-4">
              <Link href="/privacy" className="hover:text-foreground transition-colors">
                Privacy Policy
              </Link>
              <Link href="/terms" className="hover:text-foreground transition-colors">
                Terms of Service
              </Link>
            </span>
            <p>© {new Date().getFullYear()} Wavjor. Not investment, tax, or legal advice.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
