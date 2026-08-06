import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { NewsItem } from "@/lib/news-data";

const ROW_CLASS =
  "hover:bg-muted/40 -mx-2 flex items-start gap-3 rounded-lg px-2 py-3 transition-colors duration-200 first:pt-0 last:pb-0";

/**
 * Same divide-y row spacing as `SmartAlerts`' list, minus the severity-icon
 * avatar (not applicable to a headline list). `item.url === "#"` is
 * `news-data.ts`'s own existing marker for a mock/fallback headline (real
 * FMP news is fully blocked on this app's plan — see that file's doc
 * comment) — surfaced here as a visible "Sample" badge so a fallback
 * headline is never mistaken for a real, live one.
 */
export function NewsCard({ item, showSymbols = false }: { item: NewsItem; showSymbols?: boolean }) {
  const isLinkable = item.url !== "#";

  const content = (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <div className="flex items-start justify-between gap-2">
        <p className="line-clamp-2 text-sm font-semibold">{item.headline}</p>
        {showSymbols && item.symbols.length > 0 && (
          <Badge variant="news" className="shrink-0">
            {item.symbols[0]}
          </Badge>
        )}
      </div>
      <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
        {item.source} · {item.publishedAt}
        {!isLinkable && (
          <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
            Sample
          </Badge>
        )}
      </p>
    </div>
  );

  if (isLinkable) {
    return (
      <a href={item.url} target="_blank" rel="noopener noreferrer" className={cn(ROW_CLASS)}>
        {content}
      </a>
    );
  }

  return <div className={ROW_CLASS}>{content}</div>;
}
