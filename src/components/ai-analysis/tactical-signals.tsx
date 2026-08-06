"use client";

import { useState } from "react";
import {
  ArrowRight,
  PauseCircle,
  RefreshCw,
  Shield,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import type { VariantProps } from "class-variance-authority";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { mockTacticalSignals, type TacticalAction } from "@/lib/mock-portfolio-data";
import { SignalDetailModal } from "@/components/ai-analysis/signal-detail-modal";

const ACTION_TONE: Record<
  TacticalAction,
  {
    icon: LucideIcon;
    badgeVariant: VariantProps<typeof badgeVariants>["variant"];
    className: string;
  }
> = {
  REBALANCE: { icon: RefreshCw, badgeVariant: "signal", className: "bg-primary/10 text-primary" },
  HEDGE: { icon: Shield, badgeVariant: "loss", className: "bg-loss/10 text-loss" },
  HOLD: { icon: PauseCircle, badgeVariant: "outline", className: "bg-muted text-muted-foreground" },
};

/**
 * The premium replacement for the earlier generic risk/opportunity/info
 * grid — same underlying idea (AI-generated portfolio actions), but framed
 * with explicit action verbs, a confidence pill, and now a click-through
 * detail modal per signal (step-by-step plan, score impact, reasoning).
 */
export function TacticalSignals() {
  const [selectedSignal, setSelectedSignal] = useState(mockTacticalSignals[0]);
  const [isModalOpen, setIsModalOpen] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Sparkles className="text-gold size-4 shrink-0" aria-hidden="true" />
        <h2 className="font-heading text-lg font-semibold">
          AI tactical signals &amp; rebalancing
        </h2>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {mockTacticalSignals.map((signal) => {
          const tone = ACTION_TONE[signal.action];
          const Icon = tone.icon;
          return (
            <Card
              key={signal.id}
              onClick={() => {
                setSelectedSignal(signal);
                setIsModalOpen(true);
              }}
              className="bg-card/70 hover:ring-gold/40 cursor-pointer shadow-md backdrop-blur-xl transition-all duration-300 hover:shadow-lg"
            >
              <CardContent className="flex flex-col gap-3 py-5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-full",
                      tone.className,
                    )}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <Badge variant={tone.badgeVariant}>{signal.action}</Badge>
                </div>
                <p className="text-sm font-semibold">{signal.title}</p>
                <p className="text-muted-foreground text-xs leading-relaxed">{signal.reasoning}</p>
                <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                  <span className="text-gold text-glow-gold text-xs font-semibold tabular-nums">
                    {signal.confidence}% AI Confidence
                  </span>
                  <span className="text-muted-foreground flex items-center gap-1 text-[11px] font-medium">
                    Details &amp; simulation
                    <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
                  </span>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <SignalDetailModal signal={selectedSignal} open={isModalOpen} onOpenChange={setIsModalOpen} />
    </div>
  );
}
