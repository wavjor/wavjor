import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { NewsSkeleton } from "@/components/news/news-skeleton";

export default function NewsLoading() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-8 w-24" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardContent>
          <Skeleton className="mb-4 h-9 w-full max-w-xs rounded-lg" />
          <NewsSkeleton count={6} />
        </CardContent>
      </Card>
    </div>
  );
}
