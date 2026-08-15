import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  Experiment,
  ExperimentAssignment,
  ExperimentObservation,
  ExperimentVariant,
} from "@/features/experiments/types";

const MAX_BOUNDED_ROWS = 500;

/**
 * Research Experiment Framework V1 — staff-only reads/writes (RLS gated to
 * `is_staff()`/`is_super_admin()`, same discipline as `feature_flags`), so
 * every function here uses the service-role client, gated in `actions.ts`
 * by `requirePanelAdmin()` before any of these are ever called.
 */

export async function listExperiments(): Promise<Experiment[]> {
  const adminClient = createAdminClient();
  const { data, error } = await adminClient
    .from("experiments")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(MAX_BOUNDED_ROWS);
  if (error) throw new Error(`experiments listExperiments failed: ${error.message}`);
  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    hypothesis: row.hypothesis,
    status: row.status,
    ownerNote: row.owner_note,
    createdBy: row.created_by,
    createdAt: row.created_at,
    startedAt: row.started_at,
    endedAt: row.ended_at,
  }));
}

export async function getExperiment(experimentId: string): Promise<Experiment | null> {
  const adminClient = createAdminClient();
  const { data, error } = await adminClient.from("experiments").select("*").eq("id", experimentId).maybeSingle();
  if (error) throw new Error(`experiments getExperiment failed: ${error.message}`);
  if (!data) return null;
  return {
    id: data.id,
    name: data.name,
    hypothesis: data.hypothesis,
    status: data.status,
    ownerNote: data.owner_note,
    createdBy: data.created_by,
    createdAt: data.created_at,
    startedAt: data.started_at,
    endedAt: data.ended_at,
  };
}

export async function createExperiment(params: {
  name: string;
  hypothesis: string;
  ownerNote: string | null;
  createdBy: string;
}): Promise<Experiment> {
  const adminClient = createAdminClient();
  const { data, error } = await adminClient
    .from("experiments")
    .insert({ name: params.name, hypothesis: params.hypothesis, owner_note: params.ownerNote, created_by: params.createdBy })
    .select("*")
    .single();
  if (error) throw new Error(`experiments createExperiment failed: ${error.message}`);
  return {
    id: data.id,
    name: data.name,
    hypothesis: data.hypothesis,
    status: data.status,
    ownerNote: data.owner_note,
    createdBy: data.created_by,
    createdAt: data.created_at,
    startedAt: data.started_at,
    endedAt: data.ended_at,
  };
}

export async function setExperimentStatus(params: {
  experimentId: string;
  status: Experiment["status"];
  now: string;
}): Promise<void> {
  const adminClient = createAdminClient();
  const { error } = await adminClient
    .from("experiments")
    .update({
      status: params.status,
      ...(params.status === "RUNNING" ? { started_at: params.now } : {}),
      ...(params.status === "COMPLETE" || params.status === "CANCELLED" ? { ended_at: params.now } : {}),
    })
    .eq("id", params.experimentId);
  if (error) throw new Error(`experiments setExperimentStatus failed: ${error.message}`);
}

export async function listVariants(experimentId: string): Promise<ExperimentVariant[]> {
  const adminClient = createAdminClient();
  const { data, error } = await adminClient
    .from("experiment_variants")
    .select("*")
    .eq("experiment_id", experimentId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`experiment_variants listVariants failed: ${error.message}`);
  return (data ?? []).map((row) => ({
    id: row.id,
    experimentId: row.experiment_id,
    kind: row.kind,
    label: row.label,
    description: row.description,
    configSnapshot: (row.config_snapshot ?? {}) as Record<string, unknown>,
    configHash: row.config_hash,
    createdAt: row.created_at,
  }));
}

export async function createVariant(params: {
  experimentId: string;
  kind: ExperimentVariant["kind"];
  label: string;
  description: string | null;
  configSnapshot: Record<string, unknown>;
  configHash: string;
}): Promise<ExperimentVariant> {
  const adminClient = createAdminClient();
  const { data, error } = await adminClient
    .from("experiment_variants")
    .insert({
      experiment_id: params.experimentId,
      kind: params.kind,
      label: params.label,
      description: params.description,
      config_snapshot: params.configSnapshot,
      config_hash: params.configHash,
    })
    .select("*")
    .single();
  if (error) throw new Error(`experiment_variants createVariant failed: ${error.message}`);
  return {
    id: data.id,
    experimentId: data.experiment_id,
    kind: data.kind,
    label: data.label,
    description: data.description,
    configSnapshot: (data.config_snapshot ?? {}) as Record<string, unknown>,
    configHash: data.config_hash,
    createdAt: data.created_at,
  };
}

export async function listAssignments(experimentId: string): Promise<ExperimentAssignment[]> {
  const adminClient = createAdminClient();
  const { data, error } = await adminClient
    .from("experiment_assignments")
    .select("*")
    .eq("experiment_id", experimentId)
    .limit(MAX_BOUNDED_ROWS);
  if (error) throw new Error(`experiment_assignments listAssignments failed: ${error.message}`);
  return (data ?? []).map((row) => ({
    id: row.id,
    experimentId: row.experiment_id,
    variantId: row.variant_id,
    subjectKey: row.subject_key,
    assignedAt: row.assigned_at,
  }));
}

/**
 * Idempotent insert — a duplicate `(experiment_id, subject_key)` hits the
 * unique index and is treated as a no-op success (the real "never reassign
 * silently" guarantee), never an overwrite.
 */
const UNIQUE_VIOLATION = "23505";

export async function recordAssignment(params: {
  experimentId: string;
  variantId: string;
  subjectKey: string;
}): Promise<void> {
  const adminClient = createAdminClient();
  const { error } = await adminClient.from("experiment_assignments").insert({
    experiment_id: params.experimentId,
    variant_id: params.variantId,
    subject_key: params.subjectKey,
  });
  if (error && error.code !== UNIQUE_VIOLATION) {
    throw new Error(`experiment_assignments recordAssignment failed: ${error.message}`);
  }
}

export async function listObservations(experimentId: string): Promise<ExperimentObservation[]> {
  const adminClient = createAdminClient();
  const { data, error } = await adminClient
    .from("experiment_observations")
    .select("*")
    .eq("experiment_id", experimentId)
    .limit(MAX_BOUNDED_ROWS);
  if (error) throw new Error(`experiment_observations listObservations failed: ${error.message}`);
  return (data ?? []).map((row) => ({
    id: row.id,
    experimentId: row.experiment_id,
    variantId: row.variant_id,
    subjectKey: row.subject_key,
    decisionRef: (row.decision_ref ?? {}) as Record<string, unknown>,
    outcomeRef: row.outcome_ref as ExperimentObservation["outcomeRef"],
    observedAt: row.observed_at,
  }));
}

export async function recordObservation(params: {
  experimentId: string;
  variantId: string;
  subjectKey: string;
  decisionRef: Record<string, unknown>;
  outcomeRef: ExperimentObservation["outcomeRef"];
  observedAt: string;
}): Promise<void> {
  const adminClient = createAdminClient();
  const { error } = await adminClient.from("experiment_observations").insert({
    experiment_id: params.experimentId,
    variant_id: params.variantId,
    subject_key: params.subjectKey,
    decision_ref: params.decisionRef,
    outcome_ref: params.outcomeRef,
    observed_at: params.observedAt,
  });
  if (error) throw new Error(`experiment_observations recordObservation failed: ${error.message}`);
}
