import type { ReactNode } from "react";

/** Radar Experience V1 (Phase 4) — one vertical list column (desktop 3-up grid, or one mobile tab panel). No card chrome — thin separators between rows, matching this app's established open-surface/table idiom (see Phase 2's Positions table). */
export function RadarColumn({
  title,
  count,
  children,
  emptyState,
  id,
}: {
  title: string;
  count: number;
  children: ReactNode;
  emptyState: ReactNode;
  /** Product Shell / Legacy Cleanup Pass — scroll target for Today's "see full plan"/"see all" links (`?section=owned|candidates`), and for the desktop grid where there are no tabs to switch. */
  id?: string;
}) {
  return (
    <section id={id} className="flex scroll-mt-6 flex-col gap-2">
      <div className="flex items-center justify-between">
        <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
          {title}
        </p>
        {count > 0 && (
          <span className="text-muted-foreground/70 text-xs tabular-nums">{count}</span>
        )}
      </div>
      <div className="border-border/40 min-h-24 rounded-xl border">
        {count === 0 ? emptyState : <div className="flex flex-col px-2">{children}</div>}
      </div>
    </section>
  );
}
