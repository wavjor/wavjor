"use client";

import { Bell, Sparkles, Zap } from "lucide-react";
import { StatCard } from "@/components/ui/stat-card";
import { useAlertsStore } from "@/stores/alerts-store";

const CARD_CLASS =
  "bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg";

export function AlertsMetrics() {
  const rules = useAlertsStore((state) => state.rules);

  const totalActive = rules.filter((rule) => rule.enabled).length;
  const triggeredToday = rules.filter((rule) => rule.triggeredToday).length;
  const aiRuleTriggers = rules.filter(
    (rule) => rule.isAiGenerated && rule.lastTriggered !== null,
  ).length;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <StatCard
        label="Total active alerts"
        value={totalActive}
        icon={Bell}
        className={CARD_CLASS}
      />
      <StatCard label="Triggered today" value={triggeredToday} icon={Zap} className={CARD_CLASS} />
      <StatCard
        label="AI rule triggers"
        value={aiRuleTriggers}
        icon={Sparkles}
        description="AI-generated rules that have fired"
        className={CARD_CLASS}
      />
    </div>
  );
}
