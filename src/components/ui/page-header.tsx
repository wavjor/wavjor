import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  action,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <div className="flex flex-col gap-1.5">
        <h1 className="animate-in fade-in slide-in-from-bottom-1 font-heading text-2xl font-semibold tracking-tight duration-500">
          {title}
        </h1>
        {description && (
          <p
            style={{ animationDelay: "120ms" }}
            className="animate-in fade-in slide-in-from-bottom-1 text-muted-foreground text-sm leading-relaxed duration-700 sm:text-base"
          >
            {description}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
