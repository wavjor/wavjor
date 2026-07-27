"use client";

import { type FormEvent, type ReactElement, useState, useTransition } from "react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AssetCombobox } from "@/components/assets/asset-combobox";
import { mockAssets } from "@/lib/mock-assets-data";
import type { NotificationMethod } from "@/lib/mock-alerts-data";
import { useAlertsStore } from "@/stores/alerts-store";
import { createAlertRule } from "@/features/alerts/actions";

type MetricType = "price-above" | "price-below" | "percent-up" | "percent-down";

const METRIC_LABEL: Record<MetricType, string> = {
  "price-above": "Price above",
  "price-below": "Price below",
  "percent-up": "Daily change up",
  "percent-down": "Daily change down",
};

const NOTIFICATION_LABEL: Record<NotificationMethod, string> = {
  push: "Push notification",
  email: "Email",
  sms: "SMS",
};

/**
 * Covers the price/volatility category specifically — that's the flow with
 * a well-defined asset + metric + threshold shape. Portfolio-risk/AI rules
 * are system-level heuristics, not something built one asset at a time.
 */
export function CreateAlertModal({
  presetSymbol,
  trigger,
}: {
  presetSymbol?: string;
  trigger?: ReactElement;
}) {
  const addRule = useAlertsStore((state) => state.addRule);
  const [open, setOpen] = useState(false);
  const [symbol, setSymbol] = useState(presetSymbol ?? "");
  const [metric, setMetric] = useState<MetricType>("price-above");
  const [threshold, setThreshold] = useState("");
  const [notification, setNotification] = useState<NotificationMethod>("push");

  const selectedAsset = mockAssets.find((asset) => asset.symbol === symbol);
  const isPercentMetric = metric === "percent-up" || metric === "percent-down";
  const thresholdValue = Number(threshold);
  const isValid = Boolean(selectedAsset) && thresholdValue > 0;
  const [isPending, startTransition] = useTransition();

  function resetForm() {
    setSymbol(presetSymbol ?? "");
    setMetric("price-above");
    setThreshold("");
    setNotification("push");
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!selectedAsset || !isValid) return;

    const metricLabel = isPercentMetric
      ? `${METRIC_LABEL[metric]} ${thresholdValue}%`
      : `${METRIC_LABEL[metric]} ${selectedAsset.currency === "TRY" ? "₺" : "$"}${thresholdValue.toLocaleString()}`;
    const targetLabel = selectedAsset.symbol;

    startTransition(async () => {
      const result = await createAlertRule({
        category: "price",
        targetLabel,
        metricLabel,
        notificationMethod: notification,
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
        enabled: true,
        lastTriggered: null,
        triggeredToday: false,
        isAiGenerated: false,
      });
      toast.success(`Alert created for ${targetLabel}`, { description: metricLabel });
      resetForm();
      setOpen(false);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) resetForm();
      }}
    >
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
            <DialogTitle>Create alert</DialogTitle>
            <DialogDescription>Get notified when a price or volatility condition is met.</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="create-alert-asset">Target asset</Label>
            <AssetCombobox id="create-alert-asset" value={symbol} onChange={setSymbol} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-alert-metric">Metric</Label>
              <Select value={metric} onValueChange={(value) => setMetric(value as MetricType)}>
                <SelectTrigger id="create-alert-metric">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(METRIC_LABEL) as MetricType[]).map((key) => (
                    <SelectItem key={key} value={key}>
                      {METRIC_LABEL[key]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-alert-threshold">
                Threshold {isPercentMetric ? "(%)" : selectedAsset ? `(${selectedAsset.currency})` : ""}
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
            <Label htmlFor="create-alert-notification">Notification method</Label>
            <Select value={notification} onValueChange={(value) => setNotification(value as NotificationMethod)}>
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

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!isValid || isPending}>
              {isPending ? "Saving..." : "Save alert"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
