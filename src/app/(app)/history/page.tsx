import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { HistoryTransactionsList } from "@/components/history/history-transactions-list";
import { ActivityTimeline } from "@/components/activity/activity-timeline";
import { getRecentPortfolioTransactionsForUser } from "@/features/portfolio/transactions-service";
import { getRecentActivityAction } from "@/features/activity/actions";
import { attributeTransactionsForUser } from "@/features/decision-tracking/execution-attribution-service";
import { resolveSession } from "@/lib/session";

export const metadata: Metadata = { title: "History" };

const TRANSACTIONS_LIMIT = 100;

/**
 * History V1 (Phase 6B) — `/history`, exactly 2 tabs: Transactions (Phase
 * 1's real `portfolio_transactions` ledger) and Radar History. The Radar
 * History tab deliberately reuses `features/activity/` + `ActivityTimeline`
 * verbatim (already-built, already-paginated, already covers BOTH material
 * action changes AND the thesis-strengthened/weakened/evidence-change
 * events `decision_events` alone can't represent) rather than rebuilding a
 * second, narrower view over raw `DecisionTransition[]` — the exact same
 * source `/activity` already renders. `/activity` itself is untouched;
 * Phase 8 decides its fate (redirect here, retirement, etc.).
 */
export default async function HistoryPage() {
  const [transactions, activityPage] = await Promise.all([
    getRecentPortfolioTransactionsForUser(TRANSACTIONS_LIMIT),
    getRecentActivityAction({ limit: 30 }),
  ]);

  // Recommendation -> Execution Attribution — resolved here, once, for
  // every transaction on the page (never per-row), then handed down as a
  // plain lookup. `isPreview`/session-less both degrade to an empty map
  // (every transaction reads as unattributed), matching this page's
  // existing dev-preview/no-session discipline elsewhere.
  const { user, isPreview } = await resolveSession();
  const attribution =
    !user || isPreview ? new Map() : await attributeTransactionsForUser(user.id, transactions);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="History"
        description="Your transactions and everything Radar has seen change."
      />

      <Tabs defaultValue="transactions">
        <TabsList>
          <TabsTrigger value="transactions">Transactions</TabsTrigger>
          <TabsTrigger value="radar">Radar History</TabsTrigger>
        </TabsList>

        <TabsContent value="transactions">
          <HistoryTransactionsList transactions={transactions} attribution={attribution} />
        </TabsContent>

        <TabsContent value="radar">
          {"error" in activityPage ? (
            <p className="text-muted-foreground py-8 text-center text-sm">
              Wavjor couldn&apos;t load Radar history right now.
            </p>
          ) : (
            <ActivityTimeline
              initialItems={activityPage.items}
              initialNextCursor={activityPage.nextCursor}
              nowIso={new Date().toISOString()}
            />
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
