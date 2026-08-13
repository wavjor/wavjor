import type { RadarSituationRecord } from "@/features/radar-engine/types";

/**
 * Final Production Wiring Phase — reusable previous-vs-current situation
 * pairing. Both `notifyRadarTransitions()`'s production wiring and (Phase
 * 14/15) honest "previous state" display need the SAME thing: for each of
 * this run's situations, what did the SAME real situation (by
 * `radarSituationId`) look like right before this run touched it? One
 * shared pairing function, never a duplicated diff/lookup algorithm.
 *
 * Critically, `previous` here is always a REAL persisted snapshot taken
 * before this run's update — never an in-memory "have I seen this before"
 * flag. This is what makes the pairing safe on the very first tick after
 * this notification wiring deploys: an EXISTING situation (with real prior
 * history) correctly pairs with its real previous state, while only a
 * genuinely brand-new situation (created by THIS run) pairs with `previous:
 * null` — which `radar-notifications/detector.ts` already treats as "no
 * notification-worthy transition" for exactly that reason.
 */
export type RadarTransitionPair = {
  previous: RadarSituationRecord | null;
  current: RadarSituationRecord;
};

/**
 * `previousSituations` — the user's situations as persisted BEFORE this
 * run (snapshot taken prior to calling the pipeline). `currentSituations`
 * — this run's resulting situations (the same or fewer/more, as Radar
 * evolved them). Pairs by `radarSituationId`; a situation absent from
 * `previousSituations` pairs with `null` (a genuinely new situation this
 * run created).
 */
export function pairRadarTransitions(
  previousSituations: RadarSituationRecord[],
  currentSituations: RadarSituationRecord[],
): RadarTransitionPair[] {
  const previousById = new Map(
    previousSituations.map((situation) => [situation.radarSituationId, situation]),
  );
  return currentSituations.map((current) => ({
    previous: previousById.get(current.radarSituationId) ?? null,
    current,
  }));
}
