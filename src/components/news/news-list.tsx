import { Newspaper } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { NewsCard } from "@/components/news/news-card";
import type { NewsItem } from "@/lib/news-data";

export function NewsList({
  items,
  emptyTitle = "No news yet",
  emptyDescription,
  showSymbols = false,
}: {
  items: NewsItem[];
  emptyTitle?: string;
  emptyDescription?: string;
  showSymbols?: boolean;
}) {
  if (items.length === 0) {
    return <EmptyState icon={Newspaper} title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div className="divide-border/30 divide-y">
      {items.map((item) => (
        <NewsCard key={item.id} item={item} showSymbols={showSymbols} />
      ))}
    </div>
  );
}
