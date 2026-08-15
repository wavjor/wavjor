import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { ActivityTimeline } from "@/components/activity/activity-timeline";
import { getRecentActivityAction } from "@/features/activity/actions";

export const metadata: Metadata = { title: "Activity" };

/**
 * `/activity` — Final Design Implementation Pass. Wires up the existing,
 * fully-built `features/activity/` read layer (previously built but never
 * rendered anywhere) as the app's one chronological history surface,
 * absorbing what Dashboard's now-removed "While You Were Away" module used
 * to show. Zero new business logic: `getRecentActivityAction` already
 * existed and already re-derives the user server-side via `resolveSession()`.
 */
export default async function ActivityPage() {
  const page = await getRecentActivityAction({ limit: 30 });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Activity" description="A chronological record of what Wavjor has seen change." />

      {"error" in page ? (
        <div className="border-border/40 flex flex-col items-center gap-2 rounded-2xl border border-dashed py-16 text-center">
          <p className="text-foreground/80 text-sm">Wavjor couldn&apos;t load Activity right now.</p>
          <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
            It will keep trying automatically — check back shortly.
          </p>
        </div>
      ) : (
        <ActivityTimeline
          initialItems={page.items}
          initialNextCursor={page.nextCursor}
          nowIso={new Date().toISOString()}
        />
      )}
    </div>
  );
}
