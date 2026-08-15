"use server";

import { revalidatePath } from "next/cache";
import { requirePanelAdmin } from "@/lib/admin/guard";
import { createExperimentSchema, createVariantSchema, setExperimentStatusSchema } from "@/features/experiments/schema";
import { computeConfigHash, computeExperimentResult, isMutable } from "@/features/experiments/service";
import {
  createExperiment,
  createVariant,
  getExperiment,
  listExperiments,
  listObservations,
  listVariants,
  setExperimentStatus,
} from "@/features/experiments/repository";
import type { Experiment, ExperimentResult, ExperimentVariant } from "@/features/experiments/types";

/**
 * Research Experiment Framework V1 — every mutating action here requires
 * `requirePanelAdmin()`; DRAFT-only mutability and the terminal-status
 * guard are enforced here (not just documented) so "immutable experiment
 * history" / "no cherry-picking after start" are real, not aspirational.
 */

export async function getExperimentsOverview(): Promise<
  { experiment: Experiment; variants: ExperimentVariant[]; result: ExperimentResult }[]
> {
  await requirePanelAdmin();
  const experiments = await listExperiments();
  const now = new Date().toISOString();
  return Promise.all(
    experiments.map(async (experiment) => {
      const [variants, observations] = await Promise.all([
        listVariants(experiment.id),
        listObservations(experiment.id),
      ]);
      return {
        experiment,
        variants,
        result: computeExperimentResult({ experimentId: experiment.id, variants, observations, now }),
      };
    }),
  );
}

export async function createExperimentAdmin(
  input: unknown,
): Promise<{ error: string } | { success: true; experimentId: string }> {
  const parsed = createExperimentSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const admin = await requirePanelAdmin();

  const experiment = await createExperiment({
    name: parsed.data.name,
    hypothesis: parsed.data.hypothesis,
    ownerNote: parsed.data.ownerNote ?? null,
    createdBy: admin.userId,
  });

  revalidatePath("/admin/research");
  return { success: true, experimentId: experiment.id };
}

export async function createVariantAdmin(input: unknown): Promise<{ error: string } | { success: true }> {
  const parsed = createVariantSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  await requirePanelAdmin();

  const experiment = await getExperiment(parsed.data.experimentId);
  if (!experiment) return { error: "Experiment not found." };
  if (!isMutable(experiment.status)) {
    return { error: "Variants can only be added while the experiment is still DRAFT — immutable once started." };
  }

  try {
    await createVariant({
      experimentId: parsed.data.experimentId,
      kind: parsed.data.kind,
      label: parsed.data.label,
      description: parsed.data.description ?? null,
      configSnapshot: parsed.data.configSnapshot,
      configHash: computeConfigHash(parsed.data.configSnapshot),
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Failed to create variant." };
  }

  revalidatePath("/admin/research");
  return { success: true };
}

const TERMINAL_STATUSES = new Set(["COMPLETE", "CANCELLED"]);

export async function setExperimentStatusAdmin(input: unknown): Promise<{ error: string } | { success: true }> {
  const parsed = setExperimentStatusSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  await requirePanelAdmin();

  const experiment = await getExperiment(parsed.data.experimentId);
  if (!experiment) return { error: "Experiment not found." };
  if (TERMINAL_STATUSES.has(experiment.status)) {
    return { error: `This experiment is ${experiment.status} — a terminal state, no further status change allowed.` };
  }

  await setExperimentStatus({ experimentId: parsed.data.experimentId, status: parsed.data.status, now: new Date().toISOString() });

  revalidatePath("/admin/research");
  return { success: true };
}
