"use client";

import { cn } from "@/lib/utils";

/**
 * Single-select button grid shared by every new Personal Investment Profile
 * V2 onboarding step (Goal/Risk/Horizon/Activity/Capital/Loss & Profit
 * Protection) — same visual language as `investment-interests-step.tsx`'s
 * (multi-select) button grid, extended with an optional description line so
 * behavioral questions can show real sentences, not just a short label.
 */
export function ChoiceGrid<T extends string>({
  options,
  value,
  onChange,
  columns = 2,
}: {
  options: { value: T; label: string; description?: string }[];
  value: T | null;
  onChange: (value: T) => void;
  columns?: 1 | 2 | 3;
}) {
  return (
    <div
      className={cn(
        "grid gap-2",
        columns === 1 && "grid-cols-1",
        columns === 2 && "grid-cols-1 sm:grid-cols-2",
        columns === 3 && "grid-cols-2 sm:grid-cols-3",
      )}
    >
      {options.map((option) => {
        const isSelected = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex flex-col items-start gap-0.5 rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition-colors",
              isSelected
                ? "border-primary bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <span>{option.label}</span>
            {option.description && (
              <span className="text-xs font-normal opacity-80">{option.description}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
