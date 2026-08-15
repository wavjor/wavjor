import { Skeleton } from "@/components/ui/skeleton";

export default function AdminFeatureFlagsLoading() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-5 w-64" />
      <Skeleton className="h-96 rounded-xl" />
    </div>
  );
}
