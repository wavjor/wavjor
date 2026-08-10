"use server";

import { resolveSession } from "@/lib/session";
import { DEV_PREVIEW_USER } from "@/lib/dev-preview";
import { getServerPersonalSummaryInput } from "@/features/personal-intelligence/service";
import {
  buildReasoningAvailabilityMap,
  buildWavjorIntelligenceContext,
  type ReasoningAvailabilityMap,
} from "@/features/intelligence-engine/service";
import { hydrateUserModelFromMemory } from "@/features/intelligence-engine/brain/memory-hydration";
import {
  getCompressedMemoryForUser,
  getMemoryContextForUser,
  recordAndSnapshotFindingMemory,
  recordNextConsiderationObservation,
  type FindingMemorySnapshot,
  type FindingObservationInput,
} from "@/features/memory-engine/integration";
import { loadActiveAlertRuleFactsForUser } from "@/features/intelligence-engine/alert-rule-facts";
import type { AlertRuleFact } from "@/features/intelligence-engine/fact-builder";
import type {
  IntelligenceStory,
  SignalEntity,
  WavjorIntelligenceContext,
} from "@/features/intelligence-engine/types";
import type {
  CompoundFinding,
  ConflictFinding,
  RankedFinding,
  UserModel,
} from "@/features/intelligence-engine/brain/types";

/**
 * Real, currently-enabled `alert_rules` rows for the session's own user —
 * same table/columns `runAlertCheckForSession()`/`runPersonalAlertCheckForSession()`
 * (`features/alerts/trigger-engine.ts`) already read, never re-evaluated
 * here (section 30: no second alert engine). Preview mode has no real
 * `alert_rules` rows to read, so it gets an honest empty list rather than a
 * fabricated one.
 */
export async function loadActiveAlertRuleFacts(): Promise<AlertRuleFact[]> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user || isPreview) return [];

  // Background User Pipeline Wiring — the query itself now lives in the
  // shared sessionless core (`alert-rule-facts.ts`), used by both this
  // authenticated wrapper and the background pipeline. The core throws on
  // query failure; this wrapper preserves its own historical contract for
  // existing callers (reasoning/research/dashboard): a failed read
  // degrades to an empty list, never a thrown error.
  try {
    return await loadActiveAlertRuleFactsForUser(user.id, supabase);
  } catch (error) {
    console.error("[intelligence-engine/actions] loadActiveAlertRuleFacts failed", error);
    return [];
  }
}

/** Real session user id, or the stable dev-preview demo id — the one place `getWavjorIntelligenceAction` resolves "whose memory is this" from, never a client-suppliable value. */
function resolveMemoryUserId(user: { id: string } | null, isPreview: boolean): string | null {
  if (user) return user.id;
  return isPreview ? DEV_PREVIEW_USER.id : null;
}

/**
 * Phase 3D — wires the EXISTING, previously-unused
 * `hydrateUserModelFromMemory()` into the real Brain path: reads only
 * `EXPLICIT_PREFERENCE`/`INFERRED_PREFERENCE` memory (bounded by
 * `getMemoryContextForUser`'s own `types` filter — never the user's full
 * memory history) and turns it into the `UserModel` `runBrain()`'s
 * Relevance Adjustment step already knows how to consume. Never throws: a
 * Memory Engine outage (or simply "nothing to hydrate") degrades to `null`,
 * which is `applyUserModelRelevance()`'s own documented identity path — the
 * Brain then runs exactly as it did before this wiring existed, never a
 * broken or different default.
 */
async function resolveUserModel(userId: string, now: string): Promise<UserModel | null> {
  try {
    const memoryContext = await getMemoryContextForUser(userId, now, {
      types: ["EXPLICIT_PREFERENCE", "INFERRED_PREFERENCE"],
      purpose: "brain-context",
    });
    return hydrateUserModelFromMemory(memoryContext, now);
  } catch (error) {
    console.error(
      "[intelligence-engine/actions] resolveUserModel failed — Brain runs with its current default relevance",
      error,
    );
    return null;
  }
}

function observationFromStory(story: IntelligenceStory): FindingObservationInput {
  return {
    findingId: story.id,
    evaluator: "story",
    direction: story.direction,
    priorityBand: story.priorityBand as "HIGH" | "MEDIUM" | "LOW",
    confidence: story.confidence,
    relatedEntities: [story.primaryEntity],
  };
}

/**
 * `CompoundFinding`/`ConflictFinding` carry no single `direction` field the
 * way a plain story does (a compound finding is always risk-reinforcing per
 * every relationship rule that exists today; a conflict finding is a
 * genuine two-sided disagreement) — `"negative"`/`"mixed"` here are honest
 * coarse labels for the memory record's `PRIOR_FINDING.direction`, not a
 * value read off either finding shape.
 */
function observationFromRankedFinding(entry: RankedFinding): FindingObservationInput {
  if (entry.kind === "story") return observationFromStory(entry.finding as IntelligenceStory);

  if (entry.kind === "compound") {
    const compound = entry.finding as CompoundFinding;
    const relatedEntities: SignalEntity[] = [compound.entity];
    return {
      findingId: compound.id,
      evaluator: "compound",
      direction: "negative",
      priorityBand: compound.priorityBand as "HIGH" | "MEDIUM" | "LOW",
      confidence: compound.confidence,
      relatedEntities,
    };
  }

  const conflict = entry.finding as ConflictFinding;
  const relatedEntities: SignalEntity[] = [conflict.entity];
  return {
    findingId: conflict.id,
    evaluator: "conflict",
    direction: "mixed",
    priorityBand: conflict.priorityBand as "HIGH" | "MEDIUM" | "LOW",
    confidence: conflict.confidence,
    relatedEntities,
  };
}

/** Mirrors `IntelligenceSurface`'s own `buildFindings()` fallback: Brain-ranked, non-suppressed findings when available, else the plain V1 story list — so memory only ever observes what the Dashboard actually renders. */
function observationsFromContext(context: WavjorIntelligenceContext): FindingObservationInput[] {
  if (context.brain) {
    return context.brain.ranked
      .filter((entry) => !entry.suppressed)
      .map(observationFromRankedFinding);
  }
  return context.stories.map(observationFromStory);
}

export type FindingMemoryMap = Record<string, FindingMemorySnapshot>;

/** Re-exported from `service.ts` — see that module's own doc comment. `intelligence-surface.tsx` imports this type from here (alongside `getWavjorIntelligenceAction`/`FindingMemoryMap`) rather than reaching into `service.ts` directly. */
export type { ReasoningAvailabilityMap };

/**
 * The Dashboard's single entry point into the Intelligence Engine
 * (supersedes the ad-hoc `getPersonalOpportunitiesAction`/
 * `getForwardConsiderationsAction` client-side merge built in the prior
 * Dashboard pass — those two functions are left in place, unused, not
 * deleted, per this codebase's established convention for superseded
 * components). Derives holdings/cash/watchlist from
 * `getServerPersonalSummaryInput()` — the same database-backed, non-client-
 * trusting helper Ask Wavjor and Portfolio AI Analysis already use — never
 * from client-supplied state.
 *
 * Phase 3C Sprint 2 — also reads/writes the Memory Engine for every
 * currently-surfaced finding (badge/suppression snapshot keyed by
 * `findingId`) and records the Brain's single selected Next Consideration,
 * if any. Both are wrapped by `recordAndSnapshotFindingMemory`/
 * `recordNextConsiderationObservation` themselves, which never throw — a
 * Memory Engine failure degrades to an empty `memory` map, never blocks the
 * Dashboard's real `context`.
 *
 * Phase 4C — additionally returns `reasoning`, a cache/status-only
 * availability map (`NOT_ELIGIBLE`/`NOT_STARTED`/`AVAILABLE` per finding).
 * This NEVER runs the Reasoning Engine's orchestrator — Dashboard load must
 * not automatically run Reasoning; the drawer's own explicit "Reason about
 * this" action (`startReasoningForFindingAction`) is the only thing that
 * ever does. `getCompressedMemoryForUser` never throws (degrades to an empty
 * context on failure), so a Memory Engine outage degrades `reasoning` to
 * `{}` (every finding reads as not-yet-computed) rather than blocking the
 * rest of this action.
 */
export async function getWavjorIntelligenceAction(): Promise<
  | { error: string }
  | {
      success: true;
      context: WavjorIntelligenceContext;
      memory: FindingMemoryMap;
      reasoning: ReasoningAvailabilityMap;
    }
> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) {
    return { error: "Not authenticated." };
  }

  try {
    const personalInput = await getServerPersonalSummaryInput();
    if (!personalInput) {
      return { error: "Not authenticated." };
    }
    const activeAlertRules = await loadActiveAlertRuleFacts();

    // Phase 3D — resolved BEFORE the context/Brain run (not after, like the
    // per-finding memory writes below) because Relevance Adjustment happens
    // INSIDE `runBrain()`, as part of building this same context — there is
    // no later point at which a userModel could still influence this run's
    // ranking. `memoryUserId` itself is unchanged from before this wiring:
    // still the one place "whose memory is this" is resolved from the real
    // session, never a client-suppliable value.
    const memoryUserId = resolveMemoryUserId(user, isPreview);
    const userModel = memoryUserId
      ? await resolveUserModel(memoryUserId, new Date().toISOString())
      : null;
    const context = await buildWavjorIntelligenceContext(
      { ...personalInput, activeAlertRules },
      { userModel },
    );

    let memory: FindingMemoryMap = {};
    let reasoning: ReasoningAvailabilityMap = {};
    if (memoryUserId) {
      const now = new Date().toISOString();
      const observations = observationsFromContext(context);
      const snapshots = await recordAndSnapshotFindingMemory(memoryUserId, observations, now);
      memory = Object.fromEntries(snapshots);

      if (context.brain?.nextConsideration) {
        const candidate = context.brain.nextConsideration;
        await recordNextConsiderationObservation(
          memoryUserId,
          { id: candidate.id, headline: candidate.headline },
          now,
        );
      }

      try {
        const compressedMemory = await getCompressedMemoryForUser(memoryUserId, now);
        reasoning = buildReasoningAvailabilityMap(context, compressedMemory);
      } catch (error) {
        // Same "never take down the whole context" discipline as the
        // Brain's own try/catch in `buildWavjorIntelligenceContext` —
        // reasoning availability is a Phase 4C addition, so a failure here
        // must never hide the real, already-computed `stories`/`signals`/
        // `memory` this action already has.
        console.error(
          "[intelligence-engine/actions] buildReasoningAvailabilityMap failed — degrading to {}",
          error,
        );
      }
    }

    return { success: true, context, memory, reasoning };
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : "Wavjor Intelligence is unavailable right now.",
    };
  }
}
