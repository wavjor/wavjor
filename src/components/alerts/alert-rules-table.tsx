"use client";

import { toast } from "sonner";
import { Bell, Mail, MessageSquare, Pencil, Sparkles, Trash2, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn, formatRelativeTime } from "@/lib/utils";
import type { AlertRule, AlertRuleCategory, NotificationMethod } from "@/lib/mock-alerts-data";
import { useAlertsStore } from "@/stores/alerts-store";
import { removeAlertRule, toggleAlertRule } from "@/features/alerts/actions";
import { CreateAlertModal } from "@/components/alerts/create-alert-modal";

const NOTIFICATION_ICON: Record<NotificationMethod, LucideIcon> = {
  push: Bell,
  email: Mail,
  sms: MessageSquare,
};

const CATEGORY_META: Record<AlertRuleCategory, { title: string; description: string }> = {
  price: {
    title: "Price & volatility alerts",
    description: "Rules you've set on individual asset price or movement.",
  },
  "portfolio-risk": {
    title: "Portfolio risk & AI alerts",
    description: "AI-generated rules watching your portfolio and the macro backdrop.",
  },
};

function RuleGroup({ category, rules }: { category: AlertRuleCategory; rules: AlertRule[] }) {
  const toggleRule = useAlertsStore((state) => state.toggleRule);
  const removeRule = useAlertsStore((state) => state.removeRule);
  const meta = CATEGORY_META[category];

  async function handleRemove(rule: AlertRule) {
    const result = await removeAlertRule({ id: rule.id });
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    removeRule(rule.id);
    toast.success(`Alert removed: ${rule.targetLabel} — ${rule.metricLabel}`);
  }

  async function handleToggle(rule: AlertRule) {
    const result = await toggleAlertRule({ id: rule.id });
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    toggleRule(rule.id);
  }

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardHeader>
        <CardTitle>{meta.title}</CardTitle>
        <CardDescription>{meta.description}</CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        {rules.length === 0 ? (
          <div className="px-6">
            <EmptyState
              icon={Bell}
              title="No alerts yet"
              description="Create one to get started."
            />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="border-border/30 hover:bg-transparent">
                <TableHead>Rule</TableHead>
                <TableHead className="hidden md:table-cell">Notify via</TableHead>
                <TableHead className="hidden text-right lg:table-cell">Status</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Last triggered</TableHead>
                <TableHead className="hidden text-right xl:table-cell">Created</TableHead>
                <TableHead className="text-right">Active</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rules.map((rule) => {
                const NotifyIcon = NOTIFICATION_ICON[rule.notificationMethod];
                const isEditable = rule.category === "price" && !rule.isAiGenerated;
                return (
                  <TableRow key={rule.id} className="border-border/30">
                    <TableCell className="max-w-48 sm:max-w-none">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-semibold">
                          {rule.alertName || rule.targetLabel}
                        </p>
                        {rule.isAiGenerated && (
                          <Badge variant="ai" className="shrink-0">
                            <Sparkles className="size-3" aria-hidden="true" />
                            AI
                          </Badge>
                        )}
                      </div>
                      <p className="text-muted-foreground truncate text-xs">{rule.metricLabel}</p>
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden md:table-cell">
                      <span className="inline-flex items-center gap-1.5 text-xs capitalize">
                        <NotifyIcon className="size-3.5" aria-hidden="true" />
                        {rule.notificationMethod}
                      </span>
                    </TableCell>
                    <TableCell className="hidden text-right lg:table-cell">
                      {rule.symbol ? (
                        <Badge variant={rule.conditionMet ? "signal" : "outline"}>
                          {rule.conditionMet ? "Triggered" : "Watching"}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground text-xs">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden text-right text-xs sm:table-cell">
                      {rule.lastTriggered ?? "Never"}
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden text-right text-xs xl:table-cell">
                      {rule.createdAt ? formatRelativeTime(rule.createdAt) : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Switch
                        checked={rule.enabled}
                        onCheckedChange={() => handleToggle(rule)}
                        aria-label={`Toggle ${rule.targetLabel} alert`}
                        className="ml-auto"
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        {isEditable && (
                          <CreateAlertModal
                            editingRule={rule}
                            trigger={
                              <button
                                type="button"
                                aria-label={`Edit alert for ${rule.targetLabel}`}
                                className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                              >
                                <Pencil className="size-3.5" aria-hidden="true" />
                              </button>
                            }
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemove(rule)}
                          aria-label={`Delete alert for ${rule.targetLabel}`}
                          className={cn(
                            buttonVariants({ variant: "ghost", size: "icon-sm" }),
                            "hover:bg-loss/10 hover:text-loss",
                          )}
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

export function AlertRulesTable() {
  const rules = useAlertsStore((state) => state.rules);
  const priceRules = rules.filter((rule) => rule.category === "price");
  const riskRules = rules.filter((rule) => rule.category === "portfolio-risk");

  return (
    <div className="flex flex-col gap-6">
      <RuleGroup category="price" rules={priceRules} />
      <RuleGroup category="portfolio-risk" rules={riskRules} />
    </div>
  );
}
