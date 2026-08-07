import type { CompressedMemoryContext } from "@/features/memory-engine/context";
import type { ReasoningMemorySummary } from "@/features/reasoning-engine/types";

/**
 * Memory Adapter (Phase 4A.2). Converts an already-bounded
 * `CompressedMemoryContext` (`memory-engine/context.ts`'s
 * `compressMemoryContext()`) into `ReasoningMemorySummary` — never reads a
 * `MemoryRecord`, never a repository, never a `subjectKey`. This is the
 * ONLY memory-facing module in the Reasoning Engine; every other module
 * receives `ReasoningMemorySummary`, never `CompressedMemoryContext`
 * directly.
 *
 * `recurrenceNoted`/`priorResearchNoted`/`priorDismissalNoted` are derived
 * by matching against `context.ts`'s own FIXED template sentences (e.g.
 * "Related research already exists.", "User has previously dismissed
 * this.") — not free-text NLP. `compressMemoryContext()` only ever emits
 * these exact deterministic strings per payload type, so this is a stable,
 * deterministic classification, not a fragile heuristic; it only breaks if
 * that module's own template wording changes, which is an explicit,
 * accepted coupling for this phase.
 */

const MAX_FACTS = 5;

const RECURRENCE_MARKER = "times recently";
const PRIOR_RESEARCH_TEXT = "Related research already exists.";
const DISMISSAL_TEXT = "User has previously dismissed this.";

export function buildReasoningMemorySummary(
  memory: CompressedMemoryContext,
): ReasoningMemorySummary {
  const facts = memory.facts.slice(0, MAX_FACTS).map((fact) => fact.text);

  return {
    facts,
    recurrenceNoted: facts.some((text) => text.includes(RECURRENCE_MARKER)),
    priorResearchNoted: facts.some((text) => text === PRIOR_RESEARCH_TEXT),
    priorDismissalNoted: facts.some((text) => text === DISMISSAL_TEXT),
  };
}
