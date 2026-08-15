"use client";

import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Legal/Compliance Technical Completion (Pre-Phase-31 pass) — the first
 * checkbox primitive in this design system (every prior boolean control
 * used `Switch`). Added only because the signup consent checkbox needs a
 * real, unchecked-by-default, explicit-click control — same token/border
 * language as `switch.tsx`/`button.tsx`, no new visual system.
 */
function Checkbox({ className, ...props }: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "border-border data-[checked]:bg-primary data-[checked]:border-primary data-[checked]:text-primary-foreground focus-visible:ring-ring/50 size-4 shrink-0 rounded-[4px] border outline-none focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="flex items-center justify-center text-current">
        <Check className="size-3" aria-hidden="true" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
