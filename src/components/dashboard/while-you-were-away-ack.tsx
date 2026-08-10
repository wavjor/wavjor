"use client";

import { useEffect, useRef } from "react";
import { acknowledgeBackgroundIntelligenceAction } from "@/features/background-intelligence/actions";
import type { BackgroundIntelligenceItem } from "@/features/background-intelligence/types";

/**
 * Fires the explicit "these findings were actually rendered" acknowledgement
 * once the browser has genuinely painted a non-empty While You Were Away
 * list — never during SSR, never speculatively, never from a server read
 * alone. Renders nothing; this is a pure side-effect island so
 * `WhileYouWereAway` itself can stay a Server Component.
 *
 * Fire-and-forget by design (no loading state, no spinner): a failed
 * acknowledgement is always safe (`getBackgroundIntelligenceAction`'s
 * calm-only auto-advance never touches a non-empty result — see
 * `shouldAdvanceWatermark`), so the worst case is these same findings are
 * simply presented again next visit, never silently hidden.
 *
 * `acknowledgedKeyRef` dedupes by content (max observedAt + count), not by
 * effect-run-count — safe under React re-renders/strict-mode remounts,
 * since `items` is a new array reference every render but the underlying
 * content is usually unchanged; only a genuine change to what's shown
 * produces a new key and a new (correct) acknowledgement call.
 */
export function WhileYouWereAwayAcknowledge({ items }: { items: BackgroundIntelligenceItem[] }) {
  const acknowledgedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (items.length === 0) return;

    const presentedThrough = items.reduce(
      (max, item) => (item.observedAt > max ? item.observedAt : max),
      items[0].observedAt,
    );
    const key = `${presentedThrough}:${items.length}`;
    if (acknowledgedKeyRef.current === key) return;
    acknowledgedKeyRef.current = key;

    void acknowledgeBackgroundIntelligenceAction(presentedThrough).catch(() => {
      // Fire-and-forget: a failed acknowledgement is safe — see doc comment above.
    });
  }, [items]);

  return null;
}
