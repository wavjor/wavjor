"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn, formatCurrency } from "@/lib/utils";
import { ChoiceGrid } from "@/components/onboarding/choice-grid";
import {
  completeInvestmentProfileReview,
  saveAssetClassPreferences,
  saveCapitalContext,
  saveDeployableCapital,
  saveHorizonAndActivity,
  saveInvestmentGoal,
  saveLossAndProfitPreferences,
  savePositionSizingPreferences,
  saveRiskPreferences,
} from "@/features/investment-profile/actions";
import {
  ACTIVITY_STYLE_LABEL,
  BEHAVIORAL_RISK_REACTION_LABEL,
  CAPITAL_RANGE_LABEL,
  CONCENTRATION_COMFORT_LABEL,
  CONTRIBUTION_RANGE_LABEL,
  EXPERIENCE_LEVEL_LABEL,
  GOAL_LABEL,
  HORIZON_DESCRIPTION,
  HORIZON_LABEL,
  LIQUIDITY_NEED_LABEL,
  PORTFOLIO_DECLINE_TOLERANCE_LABEL,
  POSITION_LOSS_TOLERANCE_LABEL,
  PROFIT_PROTECTION_PREFERENCE_DESCRIPTION,
  PROFIT_PROTECTION_PREFERENCE_LABEL,
  RISK_LABEL_LABEL,
} from "@/features/investment-profile/labels";
import {
  ACTIVITY_STYLES,
  BEHAVIORAL_RISK_REACTIONS,
  CAPITAL_RANGES,
  CONCENTRATION_COMFORTS,
  CONTRIBUTION_RANGES,
  EXPERIENCE_LEVELS,
  INVESTMENT_GOALS,
  LIQUIDITY_NEEDS,
  PORTFOLIO_DECLINE_TOLERANCE_BANDS,
  POSITION_LOSS_TOLERANCE_BANDS,
  PROFIT_PROTECTION_PREFERENCES,
  type PersonalInvestmentProfile,
  type PersonalInvestmentProfileCompleteness,
} from "@/features/investment-profile/types";
import type { InvestmentInterest } from "@/types/database.types";

const RISK_LABELS = ["CONSERVATIVE", "BALANCED", "AGGRESSIVE"] as const;
const HORIZONS = ["SHORT_TERM", "SWING", "MEDIUM_TERM", "LONG_TERM"] as const;
const INTEREST_OPTIONS: { value: InvestmentInterest; label: string }[] = [
  { value: "stocks", label: "Stocks" },
  { value: "etfs", label: "ETFs" },
  { value: "crypto", label: "Crypto" },
  { value: "forex", label: "Forex" },
  { value: "commodities", label: "Commodities" },
  { value: "indices", label: "Indices" },
];

function Section({
  id,
  title,
  description,
  children,
  onSave,
  isPending,
}: {
  id?: string;
  title: string;
  description?: string;
  children: React.ReactNode;
  onSave: () => void;
  isPending: boolean;
}) {
  return (
    <Card id={id}>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {children}
        <Button type="button" size="sm" onClick={onSave} disabled={isPending} className="w-fit">
          {isPending ? "Saving..." : "Save"}
        </Button>
      </CardContent>
    </Card>
  );
}

/** Phase 28/29 — Settings > Investment Profile. Every section is independently save-able (same pattern as Settings > Security's multiple small forms), so updating one field never requires repeating onboarding. */
export function InvestmentProfileForm({
  defaultProfile,
}: {
  defaultProfile: PersonalInvestmentProfile;
}) {
  return (
    <div className="flex flex-col gap-4">
      <GoalSection defaultGoal={defaultProfile.goal} />
      <RiskSection
        defaultStatedRiskLabel={defaultProfile.statedRiskLabel}
        defaultBehavioralRiskReaction={defaultProfile.behavioralRiskReaction}
        defaultPortfolioDeclineTolerance={defaultProfile.portfolioDeclineTolerance}
        defaultConcentrationComfort={defaultProfile.concentrationComfort}
        effectiveRiskProfile={defaultProfile.effectiveRiskProfile}
        riskProfileConflict={defaultProfile.riskProfileConflict}
      />
      <HorizonActivitySection
        defaultHorizon={defaultProfile.investmentHorizon}
        defaultActivityStyle={defaultProfile.activityStyle}
        defaultExperienceLevel={defaultProfile.experienceLevel}
      />
      <DeployableCapitalSection
        defaultAmount={defaultProfile.deployableCapitalAmount}
        defaultTotalCash={defaultProfile.deployableCapitalTotalCash}
        defaultReservedCash={defaultProfile.deployableCapitalReservedCash}
        defaultUpdatedAt={defaultProfile.deployableCapitalUpdatedAt}
      />
      <CapitalSection
        defaultCapitalRange={defaultProfile.investableCapitalRange}
        defaultContributionRange={defaultProfile.monthlyContributionRange}
        defaultLiquidityNeed={defaultProfile.liquidityNeed}
      />
      <LossProtectionSection
        defaultLossTolerance={defaultProfile.positionLossTolerance}
        defaultProfitProtection={defaultProfile.profitProtectionPreference}
      />
      <MarketsSection
        defaultPreferred={defaultProfile.preferredAssetClasses}
        defaultExcluded={defaultProfile.excludedAssetClasses}
      />
      <PositionSizingSection
        defaultMaxWeight={defaultProfile.maxSinglePositionWeightPercent}
        defaultTargetCount={defaultProfile.targetPositionCount}
      />
    </div>
  );
}

/** Settings & Onboarding V1 — the two position-sizing preferences the master rebuild prompt's Investment Preferences spec asks for; nothing in Personal Investment Profile V2 previously captured a numeric weight/count. Stated preferences only, never an automatic rebalancing/position-count rule. */
function PositionSizingSection({
  defaultMaxWeight,
  defaultTargetCount,
}: {
  defaultMaxWeight: number | null;
  defaultTargetCount: number | null;
}) {
  const [maxWeight, setMaxWeight] = useState<string>(defaultMaxWeight?.toString() ?? "");
  const [targetCount, setTargetCount] = useState<string>(defaultTargetCount?.toString() ?? "");
  const [isPending, startTransition] = useTransition();

  function handleSave() {
    if (isPending) return;
    const parsedWeight = maxWeight.trim() === "" ? null : Number(maxWeight);
    const parsedCount = targetCount.trim() === "" ? null : Number(targetCount);
    startTransition(async () => {
      const result = await savePositionSizingPreferences({
        maxSinglePositionWeightPercent: parsedWeight,
        targetPositionCount: parsedCount,
      });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Position sizing preferences updated.");
    });
  }

  return (
    <Section
      title="Position sizing"
      description="Stated preferences only — Wavjor never enforces these automatically."
      onSave={handleSave}
      isPending={isPending}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium" htmlFor="max-position-weight">
            Maximum single position weight (%)
          </label>
          <Input
            id="max-position-weight"
            type="number"
            min={0}
            max={100}
            inputMode="decimal"
            placeholder="e.g. 15"
            value={maxWeight}
            onChange={(e) => setMaxWeight(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium" htmlFor="target-position-count">
            Target position count
          </label>
          <Input
            id="target-position-count"
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            placeholder="e.g. 12"
            value={targetCount}
            onChange={(e) => setTargetCount(e.target.value)}
          />
        </div>
      </div>
    </Section>
  );
}

function GoalSection({ defaultGoal }: { defaultGoal: PersonalInvestmentProfile["goal"] }) {
  const [goal, setGoal] = useState(defaultGoal);
  const [isPending, startTransition] = useTransition();

  function handleSave() {
    if (!goal || isPending) return;
    startTransition(async () => {
      const result = await saveInvestmentGoal({ goal });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Goal updated.");
    });
  }

  return (
    <Section
      title="Goal"
      description="What are you mainly trying to do with Wavjor?"
      onSave={handleSave}
      isPending={isPending}
    >
      <ChoiceGrid
        columns={1}
        value={goal}
        onChange={setGoal}
        options={INVESTMENT_GOALS.map((option) => ({ value: option, label: GOAL_LABEL[option] }))}
      />
    </Section>
  );
}

function RiskSection({
  defaultStatedRiskLabel,
  defaultBehavioralRiskReaction,
  defaultPortfolioDeclineTolerance,
  defaultConcentrationComfort,
  effectiveRiskProfile,
  riskProfileConflict,
}: {
  defaultStatedRiskLabel: PersonalInvestmentProfile["statedRiskLabel"];
  defaultBehavioralRiskReaction: PersonalInvestmentProfile["behavioralRiskReaction"];
  defaultPortfolioDeclineTolerance: PersonalInvestmentProfile["portfolioDeclineTolerance"];
  defaultConcentrationComfort: PersonalInvestmentProfile["concentrationComfort"];
  effectiveRiskProfile: PersonalInvestmentProfile["effectiveRiskProfile"];
  riskProfileConflict: boolean;
}) {
  const [statedRiskLabel, setStatedRiskLabel] = useState(defaultStatedRiskLabel);
  const [behavioralRiskReaction, setBehavioralRiskReaction] = useState(
    defaultBehavioralRiskReaction,
  );
  const [portfolioDeclineTolerance, setPortfolioDeclineTolerance] = useState(
    defaultPortfolioDeclineTolerance,
  );
  const [concentrationComfort, setConcentrationComfort] = useState(defaultConcentrationComfort);
  const [isPending, startTransition] = useTransition();

  function handleSave() {
    if (isPending) return;
    if (!statedRiskLabel && !behavioralRiskReaction && !portfolioDeclineTolerance) {
      toast.error("Answer at least one risk question.");
      return;
    }
    startTransition(async () => {
      const result = await saveRiskPreferences({
        statedRiskLabel,
        behavioralRiskReaction,
        portfolioDeclineTolerance,
        concentrationComfort,
      });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Risk preferences updated.");
    });
  }

  return (
    <Section title="Risk & time horizon" onSave={handleSave} isPending={isPending}>
      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">Current effective risk profile:</span>
        <span className="font-medium">{RISK_LABEL_LABEL[effectiveRiskProfile]}</span>
        {riskProfileConflict && (
          <span className="text-xs text-amber-600 dark:text-amber-400">
            (adjusted for safety — answers disagreed)
          </span>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">How would you describe yourself?</p>
        <ChoiceGrid
          columns={3}
          value={statedRiskLabel}
          onChange={setStatedRiskLabel}
          options={RISK_LABELS.map((option) => ({
            value: option,
            label: RISK_LABEL_LABEL[option],
          }))}
        />
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">
          If your portfolio fell 10% in a short period, what would you do?
        </p>
        <ChoiceGrid
          columns={1}
          value={behavioralRiskReaction}
          onChange={setBehavioralRiskReaction}
          options={BEHAVIORAL_RISK_REACTIONS.map((option) => ({
            value: option,
            label: BEHAVIORAL_RISK_REACTION_LABEL[option],
          }))}
        />
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Largest decline you could tolerate without panicking?</p>
        <ChoiceGrid
          columns={3}
          value={portfolioDeclineTolerance}
          onChange={setPortfolioDeclineTolerance}
          options={PORTFOLIO_DECLINE_TOLERANCE_BANDS.map((option) => ({
            value: option,
            label: PORTFOLIO_DECLINE_TOLERANCE_LABEL[option],
          }))}
        />
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">
          Comfort with one position becoming a large share of your portfolio?
        </p>
        <ChoiceGrid
          columns={1}
          value={concentrationComfort}
          onChange={setConcentrationComfort}
          options={CONCENTRATION_COMFORTS.map((option) => ({
            value: option,
            label: CONCENTRATION_COMFORT_LABEL[option],
          }))}
        />
      </div>
    </Section>
  );
}

function HorizonActivitySection({
  defaultHorizon,
  defaultActivityStyle,
  defaultExperienceLevel,
}: {
  defaultHorizon: PersonalInvestmentProfile["investmentHorizon"];
  defaultActivityStyle: PersonalInvestmentProfile["activityStyle"];
  defaultExperienceLevel: PersonalInvestmentProfile["experienceLevel"];
}) {
  const [investmentHorizon, setInvestmentHorizon] = useState(defaultHorizon);
  const [activityStyle, setActivityStyle] = useState(defaultActivityStyle);
  const [experienceLevel, setExperienceLevel] = useState(defaultExperienceLevel);
  const [isPending, startTransition] = useTransition();

  function handleSave() {
    if (isPending) return;
    startTransition(async () => {
      const result = await saveHorizonAndActivity({
        investmentHorizon,
        activityStyle,
        experienceLevel,
      });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Horizon & activity updated.");
    });
  }

  return (
    <Section title="Trading & activity preference" onSave={handleSave} isPending={isPending}>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">How long do you usually hold a position?</p>
        <ChoiceGrid
          columns={2}
          value={investmentHorizon}
          onChange={setInvestmentHorizon}
          options={HORIZONS.map((option) => ({
            value: option,
            label: HORIZON_LABEL[option],
            description: HORIZON_DESCRIPTION[option],
          }))}
        />
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">
          How actively do you want Wavjor to look for decisions?
        </p>
        <ChoiceGrid
          columns={1}
          value={activityStyle}
          onChange={setActivityStyle}
          options={ACTIVITY_STYLES.map((option) => ({
            value: option,
            label: ACTIVITY_STYLE_LABEL[option],
          }))}
        />
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Experience level</p>
        <ChoiceGrid
          columns={3}
          value={experienceLevel}
          onChange={setExperienceLevel}
          options={EXPERIENCE_LEVELS.map((option) => ({
            value: option,
            label: EXPERIENCE_LEVEL_LABEL[option],
          }))}
        />
      </div>
    </Section>
  );
}

/** Cash / Deployable Capital V1 Phase 8/21 — deliberately separate from `CapitalSection` below (which only ever writes a privacy-preserving band). This is the one place a real numeric figure is entered; "Available now"/"Reserved" are optional context, "Wavjor may consider deployable" is always shown as the derived read-only result. */
function DeployableCapitalSection({
  defaultAmount,
  defaultTotalCash,
  defaultReservedCash,
  defaultUpdatedAt,
}: {
  defaultAmount: number | null;
  defaultTotalCash: number | null;
  defaultReservedCash: number | null;
  defaultUpdatedAt: string | null;
}) {
  const [totalCash, setTotalCash] = useState<string>(defaultTotalCash?.toString() ?? "");
  const [reservedCash, setReservedCash] = useState<string>(defaultReservedCash?.toString() ?? "");
  const [amount, setAmount] = useState<string>(defaultAmount?.toString() ?? "");
  const [updatedAt, setUpdatedAt] = useState<string | null>(defaultUpdatedAt);
  const [isPending, startTransition] = useTransition();

  function parseAmount(value: string): number | null {
    if (value.trim() === "") return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }

  const parsedAmount = parseAmount(amount);
  const parsedTotal = parseAmount(totalCash);
  const parsedReserved = parseAmount(reservedCash);
  // Mirrors `deployable-capital/builder.ts`'s own priority: an explicit
  // amount wins; otherwise total-minus-reserved when BOTH are present.
  const derivedPreview =
    parsedAmount !== null
      ? parsedAmount
      : parsedTotal !== null && parsedReserved !== null
        ? Math.max(0, parsedTotal - parsedReserved)
        : null;

  function handleSave() {
    if (isPending) return;
    startTransition(async () => {
      const result = await saveDeployableCapital({
        amount: parsedAmount,
        totalCash: parsedTotal,
        reservedCash: parsedReserved,
      });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setUpdatedAt(new Date().toISOString());
      toast.success("Available capital updated.");
    });
  }

  return (
    <Section
      id="deployable-capital"
      title="Capital available to invest"
      description="A real, current figure Wavjor treats as available for new positions — separate from the rough range below. Clearing a field back to blank returns it to 'not set,' never zero."
      onSave={handleSave}
      isPending={isPending}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium" htmlFor="deployable-capital-amount">
            Wavjor may consider deployable
          </label>
          <Input
            id="deployable-capital-amount"
            type="number"
            min={0}
            inputMode="decimal"
            placeholder="e.g. 5000"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium" htmlFor="deployable-capital-total">
            Available now (optional)
          </label>
          <Input
            id="deployable-capital-total"
            type="number"
            min={0}
            inputMode="decimal"
            placeholder="e.g. 10000"
            value={totalCash}
            onChange={(e) => setTotalCash(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium" htmlFor="deployable-capital-reserved">
            Reserved (optional)
          </label>
          <Input
            id="deployable-capital-reserved"
            type="number"
            min={0}
            inputMode="decimal"
            placeholder="e.g. 2000"
            value={reservedCash}
            onChange={(e) => setReservedCash(e.target.value)}
          />
        </div>
      </div>
      <p className="text-muted-foreground text-sm">
        Wavjor may consider deployable:{" "}
        <span className="text-foreground font-semibold">
          {derivedPreview !== null ? formatCurrency(derivedPreview) : "Not set"}
        </span>
      </p>
      <p className="text-muted-foreground/70 text-xs">
        Updated: {updatedAt ? new Date(updatedAt).toLocaleDateString() : "Never"}
      </p>
    </Section>
  );
}

function CapitalSection({
  defaultCapitalRange,
  defaultContributionRange,
  defaultLiquidityNeed,
}: {
  defaultCapitalRange: PersonalInvestmentProfile["investableCapitalRange"];
  defaultContributionRange: PersonalInvestmentProfile["monthlyContributionRange"];
  defaultLiquidityNeed: PersonalInvestmentProfile["liquidityNeed"];
}) {
  const [investableCapitalRange, setInvestableCapitalRange] = useState(defaultCapitalRange);
  const [monthlyContributionRange, setMonthlyContributionRange] =
    useState(defaultContributionRange);
  const [liquidityNeed, setLiquidityNeed] = useState(defaultLiquidityNeed);
  const [isPending, startTransition] = useTransition();

  function handleSave() {
    if (isPending) return;
    startTransition(async () => {
      const result = await saveCapitalContext({
        investableCapitalRange,
        monthlyContributionRange,
        liquidityNeed,
      });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Capital context updated.");
    });
  }

  return (
    <Section
      title="Capital context"
      description="Rough ranges only — never an exact figure."
      onSave={handleSave}
      isPending={isPending}
    >
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">
          Approximately how much capital are you willing to invest?
        </p>
        <ChoiceGrid
          columns={2}
          value={investableCapitalRange}
          onChange={setInvestableCapitalRange}
          options={CAPITAL_RANGES.map((option) => ({
            value: option,
            label: CAPITAL_RANGE_LABEL[option],
          }))}
        />
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Do you regularly add money to your investments?</p>
        <ChoiceGrid
          columns={2}
          value={monthlyContributionRange}
          onChange={setMonthlyContributionRange}
          options={CONTRIBUTION_RANGES.map((option) => ({
            value: option,
            label: CONTRIBUTION_RANGE_LABEL[option],
          }))}
        />
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Could you need this money back unexpectedly?</p>
        <ChoiceGrid
          columns={1}
          value={liquidityNeed}
          onChange={setLiquidityNeed}
          options={LIQUIDITY_NEEDS.map((option) => ({
            value: option,
            label: LIQUIDITY_NEED_LABEL[option],
          }))}
        />
      </div>
    </Section>
  );
}

function LossProtectionSection({
  defaultLossTolerance,
  defaultProfitProtection,
}: {
  defaultLossTolerance: PersonalInvestmentProfile["positionLossTolerance"];
  defaultProfitProtection: PersonalInvestmentProfile["profitProtectionPreference"];
}) {
  const [positionLossTolerance, setPositionLossTolerance] = useState(defaultLossTolerance);
  const [profitProtectionPreference, setProfitProtectionPreference] =
    useState(defaultProfitProtection);
  const [isPending, startTransition] = useTransition();

  function handleSave() {
    if (isPending) return;
    startTransition(async () => {
      const result = await saveLossAndProfitPreferences({
        positionLossTolerance,
        profitProtectionPreference,
      });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Loss & profit preferences updated.");
    });
  }

  return (
    <Section title="Loss & profit preferences" onSave={handleSave} isPending={isPending}>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">
          Loss on a single position that would make you uncomfortable?
        </p>
        <ChoiceGrid
          columns={3}
          value={positionLossTolerance}
          onChange={setPositionLossTolerance}
          options={POSITION_LOSS_TOLERANCE_BANDS.map((option) => ({
            value: option,
            label: POSITION_LOSS_TOLERANCE_LABEL[option],
          }))}
        />
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">
          When a position is profitable and confidence weakens, Wavjor should:
        </p>
        <ChoiceGrid
          columns={1}
          value={profitProtectionPreference}
          onChange={setProfitProtectionPreference}
          options={PROFIT_PROTECTION_PREFERENCES.map((option) => ({
            value: option,
            label: PROFIT_PROTECTION_PREFERENCE_LABEL[option],
            description: PROFIT_PROTECTION_PREFERENCE_DESCRIPTION[option],
          }))}
        />
      </div>
    </Section>
  );
}

function MarketsSection({
  defaultPreferred,
  defaultExcluded,
}: {
  defaultPreferred: InvestmentInterest[];
  defaultExcluded: InvestmentInterest[];
}) {
  const [preferred, setPreferred] = useState<InvestmentInterest[]>(defaultPreferred);
  const [excluded, setExcluded] = useState<InvestmentInterest[]>(defaultExcluded);
  const [isPending, startTransition] = useTransition();

  function togglePreferred(value: InvestmentInterest) {
    setPreferred((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value],
    );
    setExcluded((prev) => prev.filter((item) => item !== value));
  }

  function toggleExcluded(value: InvestmentInterest) {
    setExcluded((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value],
    );
    setPreferred((prev) => prev.filter((item) => item !== value));
  }

  function handleSave() {
    if (isPending) return;
    startTransition(async () => {
      const result = await saveAssetClassPreferences({ preferred, excluded });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Markets updated.");
    });
  }

  return (
    <Section title="Markets" onSave={handleSave} isPending={isPending}>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Interested in</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {INTEREST_OPTIONS.map((option) => {
            const isSelected = preferred.includes(option.value);
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => togglePreferred(option.value)}
                className={cn(
                  "rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors",
                  isSelected
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Excluded (won&apos;t be shown)</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {INTEREST_OPTIONS.map((option) => {
            const isExcluded = excluded.includes(option.value);
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isExcluded}
                onClick={() => toggleExcluded(option.value)}
                className={cn(
                  "rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors",
                  isExcluded
                    ? "border-loss bg-loss/10 text-loss"
                    : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>
    </Section>
  );
}

/** Phase 29/30 — human-readable summary card + completeness state, and the one place a user can (re-)confirm review outside onboarding. */
export function InvestmentProfileSummaryCard({
  profile,
  completeness,
}: {
  profile: PersonalInvestmentProfile;
  completeness: PersonalInvestmentProfileCompleteness;
}) {
  const [isPending, startTransition] = useTransition();

  function handleConfirm() {
    if (isPending) return;
    startTransition(async () => {
      const result = await completeInvestmentProfileReview();
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Profile confirmed.");
    });
  }

  const statusLabel = completeness.decisionReadyProfile
    ? "Decision ready"
    : completeness.minimumProfile
      ? "Basic profile"
      : "Incomplete";

  return (
    <Card className="bg-card/70">
      <CardHeader>
        <CardTitle className="text-base">Your Wavjor profile</CardTitle>
        <CardDescription>
          <span
            className={cn(
              "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
              completeness.decisionReadyProfile
                ? "bg-gain/10 text-gain"
                : completeness.minimumProfile
                  ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                  : "bg-muted text-muted-foreground",
            )}
          >
            {statusLabel}
          </span>
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Goal</dt>
          <dd className="text-right font-medium">
            {profile.goal ? GOAL_LABEL[profile.goal] : "Not set"}
          </dd>
          <dt className="text-muted-foreground">Risk</dt>
          <dd className="text-right font-medium">
            {RISK_LABEL_LABEL[profile.effectiveRiskProfile]}
          </dd>
          <dt className="text-muted-foreground">Horizon</dt>
          <dd className="text-right font-medium">{HORIZON_LABEL[profile.investmentHorizon]}</dd>
          <dt className="text-muted-foreground">Activity</dt>
          <dd className="text-right font-medium">
            {profile.activityStyle ? ACTIVITY_STYLE_LABEL[profile.activityStyle] : "Not set"}
          </dd>
          <dt className="text-muted-foreground">Loss tolerance</dt>
          <dd className="text-right font-medium">
            {profile.positionLossTolerance
              ? POSITION_LOSS_TOLERANCE_LABEL[profile.positionLossTolerance]
              : "Not set"}
          </dd>
          <dt className="text-muted-foreground">Profit protection</dt>
          <dd className="text-right font-medium">
            {profile.profitProtectionPreference
              ? PROFIT_PROTECTION_PREFERENCE_LABEL[profile.profitProtectionPreference]
              : "Not set"}
          </dd>
        </dl>
        {!completeness.decisionReadyProfile && completeness.missingForDecisionReady.length > 0 && (
          <p className="text-muted-foreground text-xs">
            Complete your investment profile for clearer Wavjor decisions. Missing:{" "}
            {completeness.missingForDecisionReady.join(", ")}.
          </p>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={handleConfirm}
          disabled={isPending}
          className="w-fit"
        >
          {isPending ? "Saving..." : "Confirm profile"}
        </Button>
      </CardContent>
    </Card>
  );
}
