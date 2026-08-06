"use client";

import { useState, useTransition } from "react";
import { Check, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const STANDARD_FEATURES = [
  "Multi-asset watchlist",
  "Basic portfolio tracking",
  "Market overview & sector data",
  "Email alerts",
];

const PRO_FEATURES = [
  "Everything in Standard",
  "AI Health Score & HHI concentration analysis",
  "Tactical rebalancing signals",
  "Real-time stress test simulator",
  "Unlimited smart alerts (price + AI-generated)",
];

/**
 * No real billing/subscription backend yet — the upgrade flow simulates a
 * checkout confirmation (local state flips plan to "pro", no Stripe call),
 * consistent with the "real interactions, mock outcome" pattern used
 * elsewhere (Simulate Rebalance, stress-test scenarios).
 */
export function BillingOverview() {
  const [plan, setPlan] = useState<"standard" | "pro">("standard");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleConfirmUpgrade() {
    startTransition(() => {
      setTimeout(() => {
        setPlan("pro");
        setConfirmOpen(false);
        toast.success("Welcome to Wavjor Pro!", {
          description: "Your AI portfolio engine is now fully unlocked.",
        });
      }, 600);
    });
  }

  function handleManageBilling() {
    toast.success("Redirecting to billing portal...", {
      description: "This is a demo — no live billing provider is connected yet.",
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Current plan
            <Badge variant={plan === "pro" ? "ai" : "outline"}>
              {plan === "pro" ? "Wavjor Pro — Active" : "Standard"}
            </Badge>
          </CardTitle>
          <CardDescription>
            {plan === "pro" ? "Renews on August 27, 2026." : "You're on the free Standard plan."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <ul className="flex flex-col gap-2">
            {STANDARD_FEATURES.map((feature) => (
              <li key={feature} className="text-muted-foreground flex items-center gap-2 text-sm">
                <Check className="text-gain size-4 shrink-0" aria-hidden="true" />
                {feature}
              </li>
            ))}
          </ul>
          {plan === "pro" && (
            <Button variant="outline" className="w-fit" onClick={handleManageBilling}>
              Manage billing
            </Button>
          )}
        </CardContent>
      </Card>

      {plan === "standard" && (
        <Card className="ring-gold/40 from-gold/[0.06] via-card to-card relative bg-linear-to-br shadow-lg ring-2 backdrop-blur-xl">
          <Badge variant="ai" className="absolute -top-3 left-1/2 -translate-x-1/2">
            Recommended
          </Badge>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="text-gold size-4 shrink-0" aria-hidden="true" />
              Wavjor Pro
            </CardTitle>
            <CardDescription>Unlock the full AI portfolio intelligence engine.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p>
              <span className="text-gold text-glow-gold text-3xl font-bold">$49</span>
              <span className="text-muted-foreground text-sm"> / month</span>
            </p>
            <ul className="flex flex-col gap-2">
              {PRO_FEATURES.map((feature) => (
                <li key={feature} className="flex items-center gap-2 text-sm">
                  <Check className="text-gold size-4 shrink-0" aria-hidden="true" />
                  {feature}
                </li>
              ))}
            </ul>
            <Button
              onClick={() => setConfirmOpen(true)}
              className="from-gold to-gold text-gold-foreground relative w-fit overflow-hidden bg-linear-to-r via-[color-mix(in_oklch,var(--gold)_85%,white)] font-semibold shadow-lg"
            >
              Upgrade to Pro
            </Button>
          </CardContent>
        </Card>
      )}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm upgrade</DialogTitle>
            <DialogDescription>
              You&apos;re upgrading to Wavjor Pro for $49/month. This is a demo confirmation — no
              payment will be charged.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleConfirmUpgrade} disabled={isPending}>
              {isPending ? "Confirming..." : "Confirm upgrade"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
