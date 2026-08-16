import type { AttentionItem } from "@/features/portfolio-intelligence/v2-types";

/**
 * WAVJOR — Portfolio Page Redesign, Part 2.2 "What Needs Attention".
 *
 * Purely presentational — `items` arrives already ranked and capped (max 3)
 * by `composePortfolioIntelligenceV2()`; this component never filters,
 * ranks, or recomputes. Placed near the top of the page, ahead of Holdings,
 * per the redesign's IA ("the most important intelligence section").
 */
export function NeedsAttentionSection({ items }: { items: AttentionItem[] }) {
  if (items.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <p className="text-foreground/85 text-[13px] font-bold tracking-[0.12em] uppercase">What needs attention</p>
      <div className="flex flex-col gap-4">
        {items.map((item) => (
          <div key={item.category} className="border-border/40 flex flex-col gap-1 border-t pt-4">
            <p className="text-foreground text-sm font-semibold">{item.label}</p>
            <p className="text-foreground/80 text-sm leading-relaxed">{item.issue}</p>
            <p className="text-muted-foreground text-xs leading-relaxed">{item.whyItMatters}</p>
            {item.watching && <p className="text-muted-foreground/70 text-xs italic">Watching: {item.watching}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}
