import { EmptyState } from "@/components/ui/empty-state";
import { Receipt } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import {
  describeTransactionAction,
  describeTransactionSourceWithAttribution,
} from "@/features/portfolio/transactions-service";
import type { PortfolioTransaction } from "@/features/portfolio/position-types";
import type { HumanAction } from "@/features/human-action-engine/types";

const TRANSACTION_KIND_LABEL: Record<PortfolioTransaction["kind"], string> = {
  BUY: "Buy",
  ADD: "Add",
  REDUCE: "Reduce",
  CLOSE: "Close",
};

/**
 * History V1 (Phase 6B) — the full Transactions tab. Order per this
 * phase's own spec: asset + type/date -> what you did -> details -> result
 * -> Wavjor relation. When a recommendation was only partially executed,
 * shows both the recommended and executed amounts (Phase 1's
 * `recommendedAmount` vs `grossAmount`) rather than collapsing them into
 * one figure.
 */
export function HistoryTransactionsList({
  transactions,
  attribution,
}: {
  transactions: PortfolioTransaction[];
  /** Per-transaction-id safe recommendation match — `undefined`/`null` both mean "no safely identifiable recommendation," never a claim either way. */
  attribution?: Map<string, HumanAction | null>;
}) {
  if (transactions.length === 0) {
    return <EmptyState icon={Receipt} title="No transactions yet." />;
  }

  return (
    <div className="flex flex-col">
      {transactions.map((transaction) => {
        const sourceLabel = describeTransactionSourceWithAttribution(
          transaction,
          attribution?.get(transaction.id) ?? null,
        );
        const isPartial = sourceLabel === "Wavjor recommendation partially applied";

        return (
          <div
            key={transaction.id}
            className="border-border/30 flex flex-col gap-1.5 border-b py-4 text-sm last:border-b-0"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-foreground font-semibold">
                {transaction.symbol} · {TRANSACTION_KIND_LABEL[transaction.kind]}
              </p>
              <p className="text-muted-foreground text-xs tabular-nums">
                {transaction.transactionDate}
              </p>
            </div>

            <p className="text-foreground/85 leading-relaxed">
              {describeTransactionAction(transaction)}
            </p>

            <p className="text-muted-foreground text-xs tabular-nums">
              {transaction.quantity} shares @ {formatCurrency(transaction.executionPrice)}
            </p>

            {transaction.realizedPnl !== null && (
              <p
                className={cn(
                  "text-xs font-medium tabular-nums",
                  transaction.realizedPnl >= 0 ? "text-gain" : "text-loss",
                )}
              >
                Result: {transaction.realizedPnl >= 0 ? "+" : ""}
                {formatCurrency(transaction.realizedPnl)} realized
              </p>
            )}

            <p className="text-muted-foreground text-xs">
              {sourceLabel}
              {isPartial && transaction.recommendedAmount !== null && (
                <>
                  {" "}
                  — recommended {formatCurrency(transaction.recommendedAmount)}, executed{" "}
                  {formatCurrency(transaction.grossAmount)}
                </>
              )}
            </p>
          </div>
        );
      })}
    </div>
  );
}
