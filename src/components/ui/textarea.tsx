import * as React from "react";

import { cn } from "@/lib/utils";

/** Native `<textarea>` styled to match `Input` — no Base UI primitive needed, textarea has no complex interaction model to wrap. Auto-resize (if a caller needs it) is the caller's responsibility via a ref, same as any other uncontrolled DOM measurement. */
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "border-input placeholder:text-muted-foreground hover:border-ring/60 focus-visible:border-ring focus-visible:ring-ring/50 disabled:bg-input/50 disabled:hover:border-input aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 min-h-8 w-full resize-none rounded-lg border bg-transparent px-2.5 py-1.5 text-base transition-colors outline-none focus-visible:ring-3 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-3 md:text-sm",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
