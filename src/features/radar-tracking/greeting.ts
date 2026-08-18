/** Today Experience V1 (Phase 5) — pure, testable time-of-day greeting. `hour` is always passed in (server's local hour), never read internally, so this stays deterministic. */
export function buildGreeting(hour: number): string {
  if (hour < 5) return "Good evening";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
