"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Flag, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { AdminFeatureFlagRow } from "@/features/admin/data";
import { upsertFeatureFlag } from "@/features/admin/actions";
import { formatRelativeTime } from "@/lib/utils";

function FlagRow({ flag }: { flag: AdminFeatureFlagRow }) {
  const [isPending, startTransition] = useTransition();
  const [isEnabled, setIsEnabled] = useState(flag.isEnabled);
  const [rolloutPercentage, setRolloutPercentage] = useState(flag.rolloutPercentage);

  function save(next: { isEnabled: boolean; rolloutPercentage: number }) {
    startTransition(async () => {
      const result = await upsertFeatureFlag({
        key: flag.key,
        description: flag.description ?? undefined,
        isEnabled: next.isEnabled,
        rolloutPercentage: next.rolloutPercentage,
        targetPlans: flag.targetPlans,
        targetUserIds: flag.targetUserIds,
      });
      if ("error" in result) {
        toast.error(result.error);
        setIsEnabled(flag.isEnabled);
        setRolloutPercentage(flag.rolloutPercentage);
        return;
      }
      toast.success(`${flag.key} updated.`);
    });
  }

  return (
    <div className="border-border/50 flex flex-col gap-3 border-b py-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-semibold">{flag.key}</span>
          <Badge variant={isEnabled ? "profit" : "outline"}>{isEnabled ? "Enabled" : "Disabled"}</Badge>
        </div>
        {flag.description && <p className="text-muted-foreground text-xs">{flag.description}</p>}
        <p className="text-muted-foreground/70 text-xs">
          Updated {formatRelativeTime(flag.updatedAt)}
          {flag.targetPlans.length > 0 && ` · plans: ${flag.targetPlans.join(", ")}`}
          {flag.targetUserIds.length > 0 && ` · ${flag.targetUserIds.length} targeted user(s)`}
        </p>
      </div>
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-1.5">
          <Label htmlFor={`rollout-${flag.key}`} className="text-muted-foreground text-xs">
            Rollout %
          </Label>
          <Input
            id={`rollout-${flag.key}`}
            type="number"
            min={0}
            max={100}
            value={rolloutPercentage}
            disabled={isPending}
            onChange={(event) => {
              const value = Math.min(100, Math.max(0, Number(event.target.value) || 0));
              setRolloutPercentage(value);
            }}
            onBlur={() => save({ isEnabled, rolloutPercentage })}
            className="w-16"
          />
        </div>
        <Switch
          checked={isEnabled}
          disabled={isPending}
          onCheckedChange={(checked) => {
            setIsEnabled(checked);
            save({ isEnabled: checked, rolloutPercentage });
          }}
          aria-label={`${isEnabled ? "Disable" : "Enable"} ${flag.key}`}
        />
      </div>
    </div>
  );
}

function CreateFlagForm({ onCreated }: { onCreated: () => void }) {
  const [isPending, startTransition] = useTransition();
  const [key, setKey] = useState("");
  const [description, setDescription] = useState("");

  function handleCreate() {
    startTransition(async () => {
      const result = await upsertFeatureFlag({
        key: key.trim(),
        description: description.trim() || undefined,
        isEnabled: false,
        rolloutPercentage: 0,
        targetPlans: [],
        targetUserIds: [],
      });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(`${key.trim()} created — disabled, 0% rollout.`);
      setKey("");
      setDescription("");
      onCreated();
    });
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <div className="flex flex-1 flex-col gap-1.5">
        <Label htmlFor="new-flag-key">Key</Label>
        <Input
          id="new-flag-key"
          placeholder="my_new_feature"
          value={key}
          onChange={(event) => setKey(event.target.value)}
        />
      </div>
      <div className="flex flex-1 flex-col gap-1.5">
        <Label htmlFor="new-flag-description">Description</Label>
        <Input
          id="new-flag-description"
          placeholder="What this gates"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>
      <Button type="button" onClick={handleCreate} disabled={isPending || !key.trim()} className="gap-1.5">
        <Plus className="size-3.5" aria-hidden="true" />
        Create
      </Button>
    </div>
  );
}

/**
 * Analytics/Release Control V1 (Phase 18) — the one place staff can view and
 * operate every `feature_flags` row without direct SQL. A new flag starts
 * disabled at 0% rollout by construction (`CreateFlagForm`) — never created
 * already live.
 */
export function FeatureFlagsPanel({ flags }: { flags: AdminFeatureFlagRow[] }) {
  return (
    <div className="flex flex-col gap-6">
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Flag className="text-primary size-4 shrink-0" aria-hidden="true" />
            Create a flag
          </CardTitle>
          <CardDescription>Always starts disabled at 0% rollout.</CardDescription>
        </CardHeader>
        <CardContent>
          <CreateFlagForm onCreated={() => window.location.reload()} />
        </CardContent>
      </Card>

      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle>All flags</CardTitle>
          <CardDescription>{flags.length} flag{flags.length === 1 ? "" : "s"}.</CardDescription>
        </CardHeader>
        <CardContent>
          {flags.length === 0 ? (
            <EmptyState
              icon={Flag}
              title="No feature flags yet"
              description="Every check against a missing key evaluates to disabled — create one above to start a rollout."
            />
          ) : (
            <div className="flex flex-col">
              {flags.map((flag) => (
                <FlagRow key={flag.key} flag={flag} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
