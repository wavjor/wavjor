/** Today Experience V1 (Phase 5) — one honest, non-clickable sentence. No scan counts, no "Radar Active" technical status. */
export function TodayRadarMessage({ message }: { message: string }) {
  return <p className="text-foreground/80 text-sm leading-relaxed">{message}</p>;
}
