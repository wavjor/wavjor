import type { ComponentType, ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";

import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export type StatCardDelta = {
  value: string;
  direction?: "up" | "down" | "flat";
};

export function StatCard({
  label,
  value,
  icon: Icon,
  delta,
  description,
  children,
  className,
}: {
  label: string;
  value: string | number;
  icon?: ComponentType<{ className?: string }>;
  delta?: StatCardDelta;
  description?: string;
  children?: ReactNode;
  className?: string;
}) {
  const direction = delta?.direction ?? "flat";
  const trendClass =
    direction === "up"
      ? "text-gain"
      : direction === "down"
        ? "text-loss"
        : "text-muted-foreground";
  const TrendIcon = direction === "up" ? ArrowUpRight : direction === "down" ? ArrowDownRight : Minus;

  return (
    <Card className={cn("transition-all duration-300 hover:shadow-lg hover:ring-primary/20", className)}>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardDescription>{label}</CardDescription>
          {Icon && (
            <span className="text-muted-foreground" aria-hidden="true">
              <Icon className="size-4" />
            </span>
          )}
        </div>
        <CardTitle className="text-3xl font-semibold tracking-tight tabular-nums">
          {value}
        </CardTitle>
      </CardHeader>
      {(delta || description || children) && (
        <CardContent className="flex flex-col gap-3">
          {delta && (
            <span
              className={cn(
                "inline-flex items-center gap-1 text-sm font-medium tabular-nums",
                trendClass,
              )}
            >
              <TrendIcon className="size-3.5" aria-hidden="true" />
              {delta.value}
            </span>
          )}
          {description && <p className="text-muted-foreground text-sm">{description}</p>}
          {children}
        </CardContent>
      )}
    </Card>
  );
}
