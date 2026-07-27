import Link from "next/link";
import { useId } from "react";

import { cn } from "@/lib/utils";

const SIZE_MAP = {
  sm: { icon: "size-6", text: "text-xl" },
  md: { icon: "size-7", text: "text-2xl" },
  lg: { icon: "size-9", text: "text-3xl" },
} as const;

export type WavjorLogoSize = keyof typeof SIZE_MAP;

/** The icon-only mark — a gold-gradient stroke path, fully vector so it stays crisp at any size and has no baked-in background (unlike the old `/logo.png` raster asset). */
function LogoMark({ gradientId, className }: { gradientId: string; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={cn("shrink-0", className)}>
      <defs>
        <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="color-mix(in oklch, var(--gold) 55%, white)" />
          <stop offset="50%" stopColor="var(--gold)" />
          <stop offset="100%" stopColor="color-mix(in oklch, var(--gold) 88%, black)" />
        </linearGradient>
      </defs>
      <path
        d="M4 20c3-8 6-8 9 0s6 8 9 0 6-8 6-8"
        stroke={`url(#${gradientId})`}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * The single official brand mark — a theme-adaptive SVG (gold-gradient
 * stroke, transparent by construction) plus an optional "Wavjor" wordmark.
 * Replaces the earlier `/public/logo.png` raster swap: that asset had an
 * opaque background baked into its pixels, which no CSS could remove — a
 * vector mark is the actual fix, not a wrapper styling tweak.
 *
 * `showWordmark` lets the app sidebar drop the text when collapsed while
 * keeping the icon at a consistent size (no separate tiny size tier needed).
 * `animateIn` opts into a one-time entrance fade for shell chrome that
 * mounts once per session (marketing header, app sidebar, auth panel);
 * leave it off for anything that remounts on its own (sheets, dialogs).
 */
export function WavjorLogo({
  href,
  size = "md",
  showWordmark = true,
  animateIn = false,
  className,
}: {
  href?: string;
  size?: WavjorLogoSize;
  showWordmark?: boolean;
  animateIn?: boolean;
  className?: string;
}) {
  const gradientId = useId();
  const { icon, text } = SIZE_MAP[size];

  const content = (
    <div
      className={cn(
        "group relative inline-flex items-center gap-2",
        animateIn && "animate-in fade-in slide-in-from-bottom-1 duration-700",
      )}
    >
      <span
        aria-hidden="true"
        className="bg-gold/25 animate-glow-pulse pointer-events-none absolute -inset-3 -z-10 rounded-2xl blur-lg"
      />
      <LogoMark
        gradientId={gradientId}
        className={cn(
          icon,
          "transition-transform duration-300 ease-out group-hover:scale-105 group-hover:drop-shadow-[0_0_12px_color-mix(in_oklch,var(--gold)_50%,transparent)]",
        )}
      />
      {showWordmark && (
        <span className={cn("font-heading font-semibold tracking-tight", text)}>Wavjor</span>
      )}
    </div>
  );

  if (href) {
    return (
      <Link href={href} className={cn("inline-flex shrink-0 items-center", className)}>
        {content}
      </Link>
    );
  }

  return <div className={cn("inline-flex shrink-0 items-center", className)}>{content}</div>;
}
