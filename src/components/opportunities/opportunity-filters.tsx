"use client";

import type { ReactElement } from "react";
import { useRouter } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { SETUP_QUALITY_BAND_LABEL } from "@/features/background-intelligence/radar-intelligence-presentation";
import { THESIS_STATE_LABEL, DECISION_ACTION_LABEL } from "@/features/background-intelligence/presentation";
import { buildOpportunitiesUrl, type OpportunitiesUrlState } from "@/features/opportunities/url-params";
import type { ThesisState } from "@/features/thesis-lifecycle/types";
import type { DecisionGuidanceAction, SetupQualityBand } from "@/features/decision-guidance/types";
import type { RiskAlignment } from "@/features/personal-relevance/types";
import type { OpportunitySort } from "@/features/opportunities/types";

const SORT_LABEL: Record<OpportunitySort, string> = {
  RANKING: "Most important",
  SETUP_QUALITY: "Highest setup quality",
  ACTION_CONFIDENCE: "Highest action confidence",
  LATEST: "Newest",
  CONFIRMATION: "Closest to confirmation",
};

/** Only the four ACTIVE-feed thesis states (Phase 16/17) — Invalidated/Resolved are excluded from the default feed entirely, so filtering by them here would only ever produce an honest empty result. */
const FILTERABLE_THESIS_STATES: ThesisState[] = ["EARLY_SETUP", "CONFIRMING", "CONFIRMED", "WEAKENING"];

const FILTERABLE_ACTIONS: DecisionGuidanceAction[] = [
  "MONITOR",
  "INVESTIGATE",
  "WAIT_FOR_CONFIRMATION",
  "REVIEW_POSITION",
  "REVIEW_RISK",
  "NO_ACTION",
];

const FILTERABLE_QUALITY_BANDS: SetupQualityBand[] = [
  "EXCEPTIONAL",
  "HIGH_QUALITY",
  "EARLY_SETUP",
  "WATCHING",
];

/** Plain-language "risk fit" wording (Phase 4) — never the raw `RiskAlignment` enum, never the domain term "risk alignment" in visible UI. */
const RISK_FIT_LABEL: Record<RiskAlignment, string> = {
  ALIGNED: "Aligned with me",
  NOT_ALIGNED_WITH_YOUR_RISK_PROFILE: "Not aligned with me",
  UNKNOWN: "Unknown",
};

const ANY_THESIS_LABEL = "Any thesis";
const ANY_ACTION_LABEL = "Any action";
const ANY_RISK_LABEL = "Any";
const ANY_QUALITY_LABEL = "Any";

/**
 * ROOT CAUSE of the original "RANKING | any | any | any | any" bug
 * (Opportunities Quality/UX V1 Phase 2): base-ui's `<Select.Value>` renders
 * the raw selected `value` string by default — it does NOT look up the
 * matching `SelectItem`'s own rendered children/label. A bare
 * `<SelectValue placeholder="..." />` therefore shows the placeholder only
 * until a value is picked, then falls back to literally printing the raw
 * value (`"RANKING"`, a real enum leak — the four "any" controls only
 * *looked* fine by coincidence, since their sentinel value happened to be
 * the literal string "any"). Every `SelectValue` below MUST pass an
 * explicit `children` render function mapping value -> label; never a bare
 * `<SelectValue>` when the underlying value isn't already human text.
 */

/**
 * One labeled control — a small always-visible caption ("Sort", "Thesis",
 * "Action", "Risk fit", "Setup quality") sits above the select so its
 * purpose is legible before it's ever opened (Opportunities Quality/UX V1
 * Phase 3: the previous "RANKING | any | any | any | any" row gave the user
 * no way to tell what each control did). The caption text doubles as the
 * select's accessible name.
 */
function FilterControl({
  label,
  children,
}: {
  label: string;
  children: ReactElement;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span
        id={`opportunity-filter-${label.toLowerCase().replace(/\s+/g, "-")}`}
        className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase"
      >
        {label}
      </span>
      {children}
    </div>
  );
}

/**
 * Sort + advanced filters (Phase 6/7/28) — every option here is backed by a
 * real, already-computed field (`queryDiscoveryFeed`'s filter/sort
 * contract); there is no client-side re-ranking or re-filtering. Changing
 * any control pushes a new URL (`buildOpportunitiesUrl` always drops
 * `cursor`, so changing a filter always returns to page 1) — the Server
 * Component page re-fetches from that URL, so this component itself never
 * calls the feed action directly.
 */
export function OpportunityFilters({
  state,
  className,
}: {
  state: OpportunitiesUrlState;
  className?: string;
}) {
  const router = useRouter();

  function push(patch: Partial<Omit<OpportunitiesUrlState, "cursor">>) {
    router.push(buildOpportunitiesUrl(state, patch));
  }

  return (
    <div className={cn("flex flex-wrap items-end gap-3", className)}>
      <FilterControl label="Sort">
        <Select value={state.sort} onValueChange={(value) => push({ sort: value as OpportunitySort })}>
          <SelectTrigger
            aria-labelledby="opportunity-filter-sort"
            className="w-auto min-w-[168px]"
          >
            <SelectValue placeholder="Sort">
              {(value: OpportunitySort) => SORT_LABEL[value]}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(SORT_LABEL) as OpportunitySort[]).map((sort) => (
              <SelectItem key={sort} value={sort}>
                {SORT_LABEL[sort]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterControl>

      <FilterControl label="Thesis">
        <Select
          value={state.thesis ?? "any"}
          onValueChange={(value) => push({ thesis: value === "any" ? null : (value as ThesisState) })}
        >
          <SelectTrigger
            aria-labelledby="opportunity-filter-thesis"
            className="w-auto min-w-[140px]"
          >
            <SelectValue placeholder={ANY_THESIS_LABEL}>
              {(value: string) => (value === "any" ? ANY_THESIS_LABEL : THESIS_STATE_LABEL[value as ThesisState])}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Any thesis</SelectItem>
            {FILTERABLE_THESIS_STATES.map((thesisState) => (
              <SelectItem key={thesisState} value={thesisState}>
                {THESIS_STATE_LABEL[thesisState]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterControl>

      <FilterControl label="Action">
        <Select
          value={state.action ?? "any"}
          onValueChange={(value) =>
            push({ action: value === "any" ? null : (value as DecisionGuidanceAction) })
          }
        >
          <SelectTrigger
            aria-labelledby="opportunity-filter-action"
            className="w-auto min-w-[160px]"
          >
            <SelectValue placeholder={ANY_ACTION_LABEL}>
              {(value: string) =>
                value === "any" ? ANY_ACTION_LABEL : DECISION_ACTION_LABEL[value as DecisionGuidanceAction]
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Any action</SelectItem>
            {FILTERABLE_ACTIONS.map((action) => (
              <SelectItem key={action} value={action}>
                {DECISION_ACTION_LABEL[action]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterControl>

      <FilterControl label="Risk fit">
        <Select
          value={state.risk ?? "any"}
          onValueChange={(value) =>
            push({ risk: value === "any" ? null : (value as OpportunitiesUrlState["risk"]) })
          }
        >
          <SelectTrigger
            aria-labelledby="opportunity-filter-risk-fit"
            className="w-auto min-w-[150px]"
          >
            <SelectValue placeholder={ANY_RISK_LABEL}>
              {(value: string) => (value === "any" ? ANY_RISK_LABEL : RISK_FIT_LABEL[value as RiskAlignment])}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Any</SelectItem>
            <SelectItem value="ALIGNED">{RISK_FIT_LABEL.ALIGNED}</SelectItem>
            <SelectItem value="NOT_ALIGNED_WITH_YOUR_RISK_PROFILE">
              {RISK_FIT_LABEL.NOT_ALIGNED_WITH_YOUR_RISK_PROFILE}
            </SelectItem>
            <SelectItem value="UNKNOWN">{RISK_FIT_LABEL.UNKNOWN}</SelectItem>
          </SelectContent>
        </Select>
      </FilterControl>

      <FilterControl label="Setup quality">
        <Select
          value={state.quality ?? "any"}
          onValueChange={(value) =>
            push({ quality: value === "any" ? null : (value as SetupQualityBand) })
          }
        >
          <SelectTrigger
            aria-labelledby="opportunity-filter-setup-quality"
            className="w-auto min-w-[150px]"
          >
            <SelectValue placeholder={ANY_QUALITY_LABEL}>
              {(value: string) =>
                value === "any" ? ANY_QUALITY_LABEL : SETUP_QUALITY_BAND_LABEL[value as SetupQualityBand]
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Any</SelectItem>
            {FILTERABLE_QUALITY_BANDS.map((band) => (
              <SelectItem key={band} value={band}>
                {SETUP_QUALITY_BAND_LABEL[band]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterControl>
    </div>
  );
}
