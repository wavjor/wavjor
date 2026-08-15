"use client";

import { useState, useTransition } from "react";
import { FlaskConical } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createExperimentAdmin } from "@/features/experiments/actions";
import type { Experiment, ExperimentResult, ExperimentVariant } from "@/features/experiments/types";

/**
 * Research Experiment Framework V1 (Pre-Phase-31 completion pass) — admin-
 * only visibility + creation. Deliberately minimal: no per-variant creation
 * form here (variant/status management happens through direct admin
 * actions once an experiment is worth configuring — this panel proves the
 * DRAFT→visible pipeline is real without building UI for a workflow no
 * real experiment has used yet). Every experiment created here starts
 * DRAFT — never live, never affecting any user by construction.
 */

const STATUS_TONE: Record<Experiment["status"], "outline" | "signal" | "profit" | "loss"> = {
  DRAFT: "outline",
  READY: "signal",
  RUNNING: "signal",
  PAUSED: "outline",
  COMPLETE: "profit",
  CANCELLED: "loss",
};

function ExperimentRow({ experiment, variants, result }: { experiment: Experiment; variants: ExperimentVariant[]; result: ExperimentResult }) {
  return (
    <div className="border-border/40 flex flex-col gap-2 border-b pb-3 last:border-b-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-foreground/90 font-medium">{experiment.name}</span>
        <Badge variant={STATUS_TONE[experiment.status]}>{experiment.status}</Badge>
      </div>
      <p className="text-muted-foreground text-xs leading-relaxed">{experiment.hypothesis}</p>
      {variants.length === 0 ? (
        <p className="text-muted-foreground/70 text-xs">No variants yet.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {result.variants.map((variantResult) => (
            <span key={variantResult.variantId} className="border-border/50 rounded-lg border px-2 py-1 text-xs">
              <span className="font-medium">{variantResult.label}</span> ({variantResult.kind}) —{" "}
              {variantResult.sampleCount} sample{variantResult.sampleCount === 1 ? "" : "s"}
              {variantResult.belowMinimumSampleSize ? (
                <span className="text-muted-foreground"> · not enough data</span>
              ) : (
                <span className="text-foreground">
                  {" "}
                  · {variantResult.hitRatePercent !== null ? `${variantResult.hitRatePercent.toFixed(0)}% hit rate` : "—"}
                </span>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function ExperimentsPanel({
  overview,
}: {
  overview: { experiment: Experiment; variants: ExperimentVariant[]; result: ExperimentResult }[];
}) {
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [hypothesis, setHypothesis] = useState("");

  function handleCreate() {
    if (!name.trim() || !hypothesis.trim()) {
      toast.error("Enter both a name and a hypothesis.");
      return;
    }
    startTransition(async () => {
      const result = await createExperimentAdmin({ name: name.trim(), hypothesis: hypothesis.trim() });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Experiment created as DRAFT.");
      setName("");
      setHypothesis("");
    });
  }

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FlaskConical className="text-primary size-4 shrink-0" aria-hidden="true" />
          Experiments
        </CardTitle>
        <CardDescription>
          Observational, CONTROL-vs-CANDIDATE research — never wired to live decision guidance. Every
          experiment starts DRAFT and never affects a real user unless explicitly enabled through a
          feature flag, per experiment.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {overview.length === 0 ? (
          <p className="text-muted-foreground text-sm">No experiments yet.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {overview.map(({ experiment, variants, result }) => (
              <ExperimentRow key={experiment.id} experiment={experiment} variants={variants} result={result} />
            ))}
          </div>
        )}

        <div className="border-border/50 flex flex-col gap-2 border-t pt-3">
          <Label htmlFor="experimentName" className="text-xs">
            New experiment (starts DRAFT)
          </Label>
          <Input id="experimentName" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <Textarea
            placeholder="Hypothesis"
            value={hypothesis}
            onChange={(e) => setHypothesis(e.target.value)}
            rows={2}
          />
          <Button type="button" size="sm" className="w-fit" onClick={handleCreate} disabled={isPending}>
            {isPending ? "Creating..." : "Create experiment"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
