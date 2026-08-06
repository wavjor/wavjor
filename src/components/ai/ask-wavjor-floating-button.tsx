"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AskWavjorPanel } from "@/components/ai/ask-wavjor-panel";

/**
 * Section 21/22 — "Do not permanently occupy a large section of the
 * Dashboard." Wraps the existing `AskWavjorPanel` (unchanged logic, real
 * chat/credits/AI-provider plumbing) in a Sheet instead of leaving it
 * inline in the page flow. A restrained circular trigger using the
 * Dashboard rebuild's own Wavjor Intelligence cyan identity (`--intelligence`)
 * rather than the gold "AI-touched surface" language used elsewhere in the
 * app — this is the one deliberate, scoped departure from that convention,
 * specific to the new Dashboard's signature glow.
 */
export function AskWavjorFloatingButton() {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Ask Wavjor"
        className="group fixed right-5 bottom-5 z-40 flex size-13 items-center justify-center rounded-full sm:right-8 sm:bottom-8"
      >
        <span
          className="bg-intelligence/35 animate-glow-pulse absolute inset-0 rounded-full blur-md"
          aria-hidden="true"
        />
        <span className="bg-intelligence text-intelligence-foreground relative flex size-12 items-center justify-center rounded-full shadow-lg transition-transform duration-200 group-hover:scale-105">
          <Sparkles className="size-5" aria-hidden="true" />
        </span>
        <span className="bg-popover text-popover-foreground border-border/60 pointer-events-none absolute right-full mr-3 flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100">
          <span aria-hidden="true">✦</span>
          Ask Wavjor
        </span>
      </button>
      <SheetContent side="right" className="w-full sm:max-w-md">
        <SheetHeader className="border-border/30 border-b">
          <SheetTitle>Ask Wavjor</SheetTitle>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-4 pb-4">
          <AskWavjorPanel className="bg-transparent shadow-none ring-0 backdrop-blur-none" />
        </div>
      </SheetContent>
    </Sheet>
  );
}
