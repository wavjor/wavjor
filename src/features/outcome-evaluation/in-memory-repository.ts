import type { OutcomeEvaluation } from "@/features/outcome-evaluation/types";

/**
 * The storage boundary the Outcome Evaluation service layer is written
 * against — same `radar-engine`/`market-scanner` pattern. One row per
 * `radarSituationId`: each new evaluation upserts the CURRENT read (an
 * evolving PENDING -> RESOLVED reading for the same situation, never a
 * growing history table — Phase 10 doesn't ask for outcome history, only
 * the current measured/measurable result per situation).
 */
export interface OutcomeEvaluationRepository {
  listEvaluations(): Promise<OutcomeEvaluation[]>;
  saveEvaluation(record: OutcomeEvaluation): Promise<void>;
  /** Test-only reset — never called from production code. */
  clear(): Promise<void>;
}

export function createInMemoryOutcomeEvaluationRepository(): OutcomeEvaluationRepository {
  const evaluations = new Map<string, OutcomeEvaluation>();
  const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

  return {
    async listEvaluations() {
      return Array.from(evaluations.values())
        .map(clone)
        .sort((a, b) => a.radarSituationId.localeCompare(b.radarSituationId));
    },

    async saveEvaluation(record) {
      evaluations.set(record.radarSituationId, clone(record));
    },

    async clear() {
      evaluations.clear();
    },
  };
}
