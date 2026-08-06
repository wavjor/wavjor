import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { NewsFilters } from "@/components/news/news-filters";
import { getLatestNews } from "@/lib/news-data";

export const metadata: Metadata = { title: "News" };

export default async function NewsPage() {
  const news = await getLatestNews(20);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="News"
        description="Market headlines — filter by symbol to see what's moving a specific asset."
      />
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardContent>
          <NewsFilters initialItems={news} />
        </CardContent>
      </Card>
    </div>
  );
}
