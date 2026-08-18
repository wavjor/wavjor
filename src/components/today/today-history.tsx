import { formatCurrency, formatRelativeTime } from "@/lib/utils";
import { describeTransactionSource } from "@/features/portfolio/transactions-service";
import { buildDecisionTransitionPresentation } from "@/features/decision-tracking/presentation";
import type { PortfolioTransaction } from "@/features/portfolio/position-types";
import type { DecisionTransition } from "@/features/decision-tracking/types";

const TRANSACTION_KIND_LABEL: Record<PortfolioTransaction["kind"], string> = {
  BUY: "Buy",
  ADD: "Add",
  REDUCE: "Reduce",
  CLOSE: "Close",
};

/** Today Experience V1 (Phase 5) — short, real previews only (Phase 6B builds the full History pages). Never fabricated rows — an honest empty state when there's genuinely no history yet. */
export function TodayHistory({
  transactions,
  radarTransitions,
}: {
  transactions: PortfolioTransaction[];
  radarTransitions: DecisionTransition[];
}) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <section className="flex flex-col gap-3">
        <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
          Your Transactions
        </p>
        {transactions.length === 0 ? (
          <p className="text-muted-foreground text-sm">No transactions yet.</p>
        ) : (
          <div className="flex flex-col">
            {transactions.map((transaction) => (
              <div
                key={transaction.id}
                className="border-border/30 flex flex-col gap-0.5 border-b py-2.5 text-sm last:border-b-0"
              >
                <p className="text-foreground font-medium">
                  {transaction.symbol} · {TRANSACTION_KIND_LABEL[transaction.kind]}
                </p>
                <p className="text-muted-foreground text-xs">
                  {transaction.transactionDate} · {formatCurrency(transaction.grossAmount)} ·{" "}
                  {describeTransactionSource(transaction)}
                </p>
                {transaction.realizedPnl !== null && (
                  <p
                    className={
                      transaction.realizedPnl >= 0 ? "text-gain text-xs" : "text-loss text-xs"
                    }
                  >
                    {transaction.realizedPnl >= 0 ? "+" : ""}
                    {formatCurrency(transaction.realizedPnl)} realized
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
          Radar History
        </p>
        {radarTransitions.length === 0 ? (
          <p className="text-muted-foreground text-sm">No changes yet.</p>
        ) : (
          <div className="flex flex-col">
            {radarTransitions.map((transition) => {
              const presentation = buildDecisionTransitionPresentation(transition);
              if (!presentation) return null;
              return (
                <div
                  key={transition.eventId}
                  className="border-border/30 flex flex-col gap-0.5 border-b py-2.5 text-sm last:border-b-0"
                >
                  <p className="text-foreground font-medium">
                    {transition.symbol} · {formatRelativeTime(transition.occurredAt)}
                  </p>
                  <p className="text-muted-foreground text-xs">{presentation.subheadline}</p>
                  <p className="text-muted-foreground text-xs leading-relaxed">
                    {presentation.explanation}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
