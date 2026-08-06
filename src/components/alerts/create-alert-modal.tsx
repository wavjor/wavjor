"use client";

import { type FormEvent, type ReactElement, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { AssetCombobox } from "@/components/assets/asset-combobox";
import { mockAssets } from "@/lib/mock-assets-data";
import type { AlertRule, AlertType, NotificationMethod } from "@/lib/mock-alerts-data";
import { useAlertsStore } from "@/stores/alerts-store";
import { createAlertRule, updateAlertRule } from "@/features/alerts/actions";
import { formatCurrency } from "@/lib/utils";

const ALERT_TYPE_LABEL: Record<AlertType, string> = {
  price_above: "Price above",
  price_below: "Price below",
  percent_change: "Daily % change (either direction)",
};

const NOTIFICATION_LABEL: Record<NotificationMethod, string> = {
  push: "Push notification",
  email: "Email",
  sms: "SMS",
};

function buildMetricLabel(alertType: AlertType, value: number, currency: "USD" | "TRY"): string {
  switch (alertType) {
    case "price_above":
      return `Price above ${formatCurrency(value, { currency })}`;
    case "price_below":
      return `Price below ${formatCurrency(value, { currency })}`;
    case "percent_change":
      return `Daily move of ${value}% or more`;
  }
}

/**
 * Covers the price/volatility category specifically — that's the flow with
 * a well-defined asset + condition + threshold shape the trigger engine
 * (`features/alerts/trigger-engine.ts`) can actually evaluate.
 * Portfolio-risk/AI rules are system-level heuristics, not something built
 * one asset at a time — this modal never creates those.
 *
 * Doubles as the Edit flow: pass `editingRule` and this becomes a direct
 * field overwrite via `updateAlertRule` instead of a new row, same
 * create-vs-edit split as `AddPositionModal`.
 */
export function CreateAlertModal({
  presetSymbol,
  trigger,
  editingRule,
}: {
  presetSymbol?: string;
  trigger?: ReactElement;
  editingRule?: AlertRule;
}) {
  const addRule = useAlertsStore((state) => state.addRule);
  const updateRuleInStore = useAlertsStore((state) => state.updateRule);
  const isEditMode = Boolean(editingRule);
  const [open, setOpen] = useState(false);
  const [symbol, setSymbol] = useState(editingRule?.symbol ?? presetSymbol ?? "");
  const [alertType, setAlertType] = useState<AlertType>(editingRule?.alertType ?? "price_above");
  const [threshold, setThreshold] = useState(
    editingRule?.targetValue !== null && editingRule?.targetValue !== undefined
      ? String(editingRule.targetValue)
      : "",
  );
  const [alertName, setAlertName] = useState(editingRule?.alertName ?? "");
  const [notification, setNotification] = useState<NotificationMethod>(
    editingRule?.notificationMethod ?? "push",
  );
  const [enabled, setEnabled] = useState(editingRule?.enabled ?? true);

  const selectedAsset = mockAssets.find((asset) => asset.symbol === symbol);
  const currency = selectedAsset?.currency ?? "USD";
  const thresholdValue = Number(threshold);
  const isValid = Boolean(symbol) && !Number.isNaN(thresholdValue) && thresholdValue > 0;
  const [isPending, startTransition] = useTransition();

  // Re-prefill whenever a different rule is targeted for editing (or the
  // dialog is reopened for a fresh create) — mirrors AddPositionModal's
  // "only on isOpen" refill guard so it doesn't reset mid-edit.
  useEffect(() => {
    if (!open) return;
    setSymbol(editingRule?.symbol ?? presetSymbol ?? "");
    setAlertType(editingRule?.alertType ?? "price_above");
    setThreshold(
      editingRule?.targetValue !== null && editingRule?.targetValue !== undefined
        ? String(editingRule.targetValue)
        : "",
    );
    setAlertName(editingRule?.alertName ?? "");
    setNotification(editingRule?.notificationMethod ?? "push");
    setEnabled(editingRule?.enabled ?? true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingRule?.id]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!symbol || !isValid) return;

    const metricLabel = buildMetricLabel(alertType, thresholdValue, currency);
    const targetLabel = symbol;

    startTransition(async () => {
      if (isEditMode && editingRule) {
        const result = await updateAlertRule({
          id: editingRule.id,
          symbol,
          alertType,
          targetValue: thresholdValue,
          alertName: alertName.trim() || undefined,
          targetLabel,
          metricLabel,
          notificationMethod: notification,
        });

        if ("error" in result) {
          toast.error(result.error);
          return;
        }

        updateRuleInStore(editingRule.id, {
          symbol,
          alertType,
          targetValue: thresholdValue,
          alertName: alertName.trim() || null,
          targetLabel,
          metricLabel,
          notificationMethod: notification,
          conditionMet: false,
        });
        toast.success(`Alert updated for ${targetLabel}`, { description: metricLabel });
        setOpen(false);
        return;
      }

      const result = await createAlertRule({
        category: "price",
        symbol,
        alertType,
        targetValue: thresholdValue,
        alertName: alertName.trim() || undefined,
        targetLabel,
        metricLabel,
        notificationMethod: notification,
        enabled,
      });

      if ("error" in result) {
        toast.error(result.error);
        return;
      }

      addRule({
        id: result.id,
        category: "price",
        targetLabel,
        metricLabel,
        notificationMethod: notification,
        enabled,
        lastTriggered: null,
        triggeredToday: false,
        isAiGenerated: false,
        createdAt: new Date().toISOString(),
        symbol,
        alertType,
        targetValue: thresholdValue,
        alertName: alertName.trim() || null,
        conditionMet: false,
      });
      toast.success(`Alert created for ${targetLabel}`, { description: metricLabel });
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          trigger ?? (
            <Button>
              <Plus className="size-4" aria-hidden="true" />
              Create alert
            </Button>
          )
        }
      />
      <DialogContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{isEditMode ? "Edit alert" : "Create alert"}</DialogTitle>
            <DialogDescription>
              Get notified when a price or volatility condition is met.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="create-alert-asset">Target asset</Label>
            <AssetCombobox id="create-alert-asset" value={symbol} onChange={setSymbol} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-alert-type">Alert type</Label>
              <Select
                value={alertType}
                onValueChange={(value) => value && setAlertType(value as AlertType)}
              >
                <SelectTrigger id="create-alert-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(ALERT_TYPE_LABEL) as AlertType[]).map((key) => (
                    <SelectItem key={key} value={key}>
                      {ALERT_TYPE_LABEL[key]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-alert-threshold">
                Target value {alertType === "percent_change" ? "(%)" : `(${currency})`}
              </Label>
              <Input
                id="create-alert-threshold"
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={threshold}
                onChange={(event) => setThreshold(event.target.value)}
                placeholder="0.00"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="create-alert-name">Name (optional)</Label>
            <Input
              id="create-alert-name"
              value={alertName}
              onChange={(event) => setAlertName(event.target.value)}
              placeholder="e.g. Buy the dip"
              maxLength={100}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="create-alert-notification">Notification method</Label>
            <Select
              value={notification}
              onValueChange={(value) => value && setNotification(value as NotificationMethod)}
            >
              <SelectTrigger id="create-alert-notification">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(NOTIFICATION_LABEL) as NotificationMethod[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {NOTIFICATION_LABEL[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="create-alert-enabled" className="flex flex-col items-start gap-0.5">
              <span className="text-sm font-medium">Enabled</span>
              <span className="text-muted-foreground text-xs font-normal">
                Start watching this condition right away.
              </span>
            </Label>
            <Switch id="create-alert-enabled" checked={enabled} onCheckedChange={setEnabled} />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!isValid || isPending}>
              {isPending ? "Saving..." : isEditMode ? "Save changes" : "Save alert"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
