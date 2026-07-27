import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function ChartContainer({
  title,
  description,
  legend,
  action,
  aspect = "video",
  children,
  className,
}: {
  title?: ReactNode;
  description?: ReactNode;
  legend?: ReactNode;
  action?: ReactNode;
  aspect?: "video" | "square" | "wide";
  children: ReactNode;
  className?: string;
}) {
  const aspectClass =
    aspect === "square" ? "aspect-square" : aspect === "wide" ? "aspect-21/9" : "aspect-video";

  return (
    <Card
      className={cn(
        "bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg",
        className,
      )}
    >
      {(title || description || action) && (
        <CardHeader>
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              {title && <CardTitle>{title}</CardTitle>}
              {description && <CardDescription>{description}</CardDescription>}
            </div>
            {action && <div className="shrink-0">{action}</div>}
          </div>
        </CardHeader>
      )}
      <CardContent className="flex flex-col gap-3">
        <div className={cn("w-full", aspectClass)}>{children}</div>
        {legend && <div className="flex flex-wrap items-center gap-4 text-xs">{legend}</div>}
      </CardContent>
    </Card>
  );
}
