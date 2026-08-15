"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createExperimentAdmin } from "@/features/experiments/actions";

/**
 * Controlled Learning V1 -> Research Experiment Framework V1 connective
 * tissue (Research Gap Closure, Pre-Phase-31 completion pass) — keeps the
 * PATTERN -> HYPOTHESIS -> EXPERIMENT -> REVIEW -> HUMAN APPROVAL chain
 * real end to end. This button only ever creates a DRAFT experiment
 * pre-filled from the observation's own text — never starts it, never adds
 * a variant, never affects any user. An admin still has to explicitly
 * configure and start it later; nothing here auto-applies a pattern to
 * production.
 */
export function CreateExperimentFromObservationButton({ name, hypothesis }: { name: string; hypothesis: string }) {
  const [isPending, startTransition] = useTransition();

  function handleClick() {
    startTransition(async () => {
      const result = await createExperimentAdmin({ name, hypothesis });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Draft experiment created from this observation — configure and review it below.");
    });
  }

  return (
    <Button type="button" variant="outline" size="xs" onClick={handleClick} disabled={isPending} className="shrink-0">
      {isPending ? "Creating..." : "Create experiment"}
    </Button>
  );
}
