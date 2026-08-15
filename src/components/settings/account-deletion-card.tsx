"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cancelAccountDeletion, requestAccountDeletion } from "@/features/account-deletion/actions";
import type { AccountDeletionState } from "@/features/account-deletion/types";
import { formatRelativeTime } from "@/lib/utils";

/**
 * Account Deletion V1 (Pre-Phase-31 completion pass) — a "Danger Zone" card,
 * minimal per the pass's own "not a redesign" instruction: reuses the exact
 * `Card`/`Dialog` shapes `BillingOverview`'s confirm flow already
 * established, the `destructive` button variant that already exists, no
 * new visual system.
 */
export function AccountDeletionCard({
  email,
  initialState,
}: {
  email: string;
  initialState: AccountDeletionState;
}) {
  const [state, setState] = useState(initialState);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleRequestDeletion() {
    startTransition(async () => {
      const result = await requestAccountDeletion({ confirmEmail });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setState({
        status: "pending_deletion",
        requestedAt: new Date().toISOString(),
        effectiveAt: result.effectiveAt,
        cancelledAt: null,
      });
      setConfirmOpen(false);
      setConfirmEmail("");
      toast.success("Deletion scheduled.", {
        description: "You can cancel any time before the effective date.",
      });
    });
  }

  function handleCancel() {
    startTransition(async () => {
      const result = await cancelAccountDeletion();
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setState({ status: "active", requestedAt: null, effectiveAt: null, cancelledAt: new Date().toISOString() });
      toast.success("Account deletion cancelled.");
    });
  }

  const isPendingDeletion = state.status === "pending_deletion";

  return (
    <Card className="border-destructive/30 bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle className="text-destructive">Delete account</CardTitle>
        <CardDescription>
          {isPendingDeletion ? (
            <>
              Your account is scheduled for deletion
              {state.effectiveAt && <> on {new Date(state.effectiveAt).toLocaleDateString()}</>} — you can
              cancel any time before then.
            </>
          ) : (
            "Permanently delete your account and everything Wavjor stores for it — portfolios, watchlist, alerts, and AI history. There's a 30-day grace period before anything is actually removed."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isPendingDeletion ? (
          <Button type="button" variant="outline" onClick={handleCancel} disabled={isPending}>
            {isPending ? "Cancelling..." : "Cancel deletion"}
          </Button>
        ) : (
          <Button type="button" variant="destructive" onClick={() => setConfirmOpen(true)}>
            Delete my account
          </Button>
        )}
        {state.status === "active" && state.cancelledAt && (
          <p className="text-muted-foreground mt-2 text-xs">
            A previous deletion request was cancelled {formatRelativeTime(state.cancelledAt)}.
          </p>
        )}
      </CardContent>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete your account?</DialogTitle>
            <DialogDescription>
              This starts a 30-day grace period, not an instant delete. You can cancel any time before
              then from this same page. After the grace period, your data is permanently removed by a
              controlled cleanup process.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="confirmEmail">
              Type your email (<span className="font-medium">{email}</span>) to confirm
            </Label>
            <Input
              id="confirmEmail"
              autoComplete="off"
              value={confirmEmail}
              onChange={(event) => setConfirmEmail(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleRequestDeletion}
              disabled={isPending || confirmEmail.trim().toLowerCase() !== email.trim().toLowerCase()}
            >
              {isPending ? "Scheduling..." : "Delete my account"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
