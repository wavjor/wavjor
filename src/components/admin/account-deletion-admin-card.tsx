"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { runAccountDeletionCleanup } from "@/features/account-deletion/actions";
import type { AccountDeletionAuditEntry, PendingAccountDeletion } from "@/features/account-deletion/types";
import { formatRelativeTime } from "@/lib/utils";

/**
 * Account Deletion V1 admin visibility — read-only list of accounts
 * currently in their grace period, plus the manual cleanup trigger
 * (`runAccountDeletionCleanup`'s own doc comment explains why this stays a
 * reviewable button, never an automatic cron job, in V1). `isSuperAdmin`
 * hides the trigger for a plain 'admin' — the server action re-checks this
 * itself regardless; this is presentation only, never the real gate.
 */
export function AccountDeletionAdminCard({
  pending,
  history,
  isSuperAdmin,
}: {
  pending: PendingAccountDeletion[];
  history: AccountDeletionAuditEntry[];
  isSuperAdmin: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const dueNow = pending.filter((entry) => Date.parse(entry.effectiveAt) <= Date.now());

  function handleRunCleanup() {
    startTransition(async () => {
      const result = await runAccountDeletionCleanup();
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(`Cleanup ran — ${result.processedCount} account(s) removed, ${result.errorCount} error(s).`);
    });
  }

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle>Account deletion</CardTitle>
        <CardDescription>
          {pending.length} account{pending.length === 1 ? "" : "s"} in their 30-day grace period
          {dueNow.length > 0 && <> · {dueNow.length} past the deadline, eligible for cleanup now</>}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {pending.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {pending.map((entry) => (
              <li key={entry.userId} className="flex items-center justify-between gap-2 text-sm">
                <span className="text-foreground/85">{entry.email}</span>
                <span className="flex items-center gap-1.5">
                  {Date.parse(entry.effectiveAt) <= Date.now() && (
                    <Badge variant="loss" className="text-[10px]">
                      Due
                    </Badge>
                  )}
                  <span className="text-muted-foreground text-xs">
                    effective {formatRelativeTime(entry.effectiveAt)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}

        {isSuperAdmin && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={handleRunCleanup}
            disabled={isPending || dueNow.length === 0}
          >
            {isPending ? "Running..." : `Run cleanup now (${dueNow.length} due)`}
          </Button>
        )}

        {history.length > 0 && (
          <div className="flex flex-col gap-1 pt-1">
            <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
              Recent history
            </span>
            <ul className="flex flex-col gap-1">
              {history.slice(0, 5).map((entry) => (
                <li key={`${entry.userId}-${entry.requestedAt}`} className="text-muted-foreground text-xs">
                  {entry.email} —{" "}
                  {entry.deletedAt
                    ? `deleted ${formatRelativeTime(entry.deletedAt)}`
                    : entry.cancelledAt
                      ? `cancelled ${formatRelativeTime(entry.cancelledAt)}`
                      : `requested ${formatRelativeTime(entry.requestedAt)}`}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
