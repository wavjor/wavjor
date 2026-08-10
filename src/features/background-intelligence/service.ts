import "server-only";
import type { SignalRepository } from "@/features/signal-engine/in-memory-repository";
import type { RadarRepository } from "@/features/radar-engine/in-memory-repository";
import { getSignalRepository } from "@/features/signal-engine/persistence";
import { getRadarRepository } from "@/features/radar-engine/persistence";
import {
  radarToBackgroundItem,
  signalToBackgroundItem,
} from "@/features/background-intelligence/presentation";
import {
  EMPTY_BACKGROUND_INTELLIGENCE,
  UNAVAILABLE_BACKGROUND_INTELLIGENCE,
  type BackgroundIntelligenceAttentionClass,
  type BackgroundIntelligenceForDashboard,
  type BackgroundIntelligenceItem,
} from "@/features/background-intelligence/types";

/**
 * Phase 12 (Dashboard performance): this is a READ-ONLY path over
 * already-persisted `signal_states`/`radar_situations` rows. It never
 * triggers the Signal Engine, the Radar Engine, the Intelligence Engine,
 * the Research Engine, or an AI provider — only two bounded repository
 * reads (`listSignalStates`/`listSituations`, each hard-capped at 500 rows
 * by their own repositories). `actions.ts` is the only intended caller from
 * the Dashboard.
 *
 * NOTE (mirrors `signal-engine/persistence.ts` / `radar-engine/persistence.ts`'s
 * own doc comments): the backing migrations exist locally but have
 * deliberately NOT been applied to the shared/production Supabase project
 * yet. Until they are, both repository reads fail at query time in
 * production — the try/catch below degrades that to
 * `UNAVAILABLE_BACKGROUND_INTELLIGENCE` (an honest "we could not check"
 * state, never a fabricated "nothing changed").
 */

const MAX_WHILE_YOU_WERE_AWAY = 3;
const MAX_WAVJOR_IS_WATCHING = 6;

const ATTENTION_RANK: Record<BackgroundIntelligenceAttentionClass, number> = {
  CRITICAL: 0,
  ATTENTION: 1,
  NOTABLE: 2,
  WATCHING: 3,
  BACKGROUND_ONLY: 4,
};

function sortByAttention(items: BackgroundIntelligenceItem[]): BackgroundIntelligenceItem[] {
  return [...items].sort((a, b) => {
    const rankDiff = ATTENTION_RANK[a.attentionClass] - ATTENTION_RANK[b.attentionClass];
    if (rankDiff !== 0) return rankDiff;
    return b.observedAt.localeCompare(a.observedAt);
  });
}

export type BackgroundIntelligenceRepositories = {
  signalRepository: SignalRepository;
  radarRepository: RadarRepository;
};

/**
 * `userId` must already be derived server-side from a real session (see
 * `actions.ts`) — this function trusts its caller on scoping the same way
 * every other engine repository does (row-level `userId` filter, no client
 * input shapes anything here). `repositories` is injectable for tests only;
 * production always resolves the real Supabase-backed repositories.
 */
export async function getBackgroundIntelligenceForUser(
  userId: string,
  repositories?: BackgroundIntelligenceRepositories,
): Promise<BackgroundIntelligenceForDashboard> {
  try {
    const signalRepository = repositories?.signalRepository ?? (await getSignalRepository());
    const radarRepository = repositories?.radarRepository ?? (await getRadarRepository());

    const [signalRecords, radarRecords] = await Promise.all([
      signalRepository.listSignalStates(userId),
      radarRepository.listSituations(userId),
    ]);

    const hasAnyBackgroundHistory = signalRecords.length > 0 || radarRecords.length > 0;
    if (!hasAnyBackgroundHistory) return EMPTY_BACKGROUND_INTELLIGENCE;

    const allItems = [
      ...signalRecords.map(signalToBackgroundItem),
      ...radarRecords.map(radarToBackgroundItem),
    ];

    const whileYouWereAway = sortByAttention(
      allItems.filter(
        (item) =>
          item.isNewSinceLastView &&
          (item.attentionClass === "CRITICAL" ||
            item.attentionClass === "ATTENTION" ||
            item.attentionClass === "NOTABLE"),
      ),
    ).slice(0, MAX_WHILE_YOU_WERE_AWAY);

    const wavjorIsWatching = sortByAttention(
      allItems.filter((item) => item.attentionClass === "WATCHING"),
    ).slice(0, MAX_WAVJOR_IS_WATCHING);

    return { whileYouWereAway, wavjorIsWatching, hasAnyBackgroundHistory, unavailable: false };
  } catch (error) {
    console.error(
      "[background-intelligence/service] getBackgroundIntelligenceForUser() failed — degrading to unavailable, never fabricating state",
      error,
    );
    return UNAVAILABLE_BACKGROUND_INTELLIGENCE;
  }
}
