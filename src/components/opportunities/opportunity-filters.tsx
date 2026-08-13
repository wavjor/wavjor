"use client";

import { useRouter } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SETUP_QUALITY_BAND_LABEL } from "@/features/background-intelligence/radar-intelligence-presentation";
import { THESIS_STATE_LABEL, DECISION_ACTION_LABEL } from "@/features/background-intelligence/presentation";
import { buildOpportunitiesUrl, type OpportunitiesUrlState } from "@/features/opportunities/url-params";
import type { ThesisState } from "@/features/thesis-lifecycle/types";
import type { DecisionGuidanceAction, SetupQualityBand } from "@/features/decision-guidance/types";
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

/**
 * Sort + advanced filters (Phase 6/7/28) — every option here is backed by a
 * real, already-computed field (`queryDiscoveryFeed`'s filter/sort
 * contract); there is no client-side re-ranking or re-filtering. Changing
 * any control pushes a new URL (`buildOpportunitiesUrl` always drops
 * `cursor`, so changing a filter always returns to page 1) — the Server
 * Component page re-fetches from that URL, so this component itself never
 * calls the feed action directly.
 */
export function OpportunityFilters({ state }: { state: OpportunitiesUrlState }) {
  const router = useRouter();

  function push(patch: Partial<Omit<OpportunitiesUrlState, "cursor">>) {
    router.push(buildOpportunitiesUrl(state, patch));
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={state.sort} onValueChange={(value) => push({ sort: value as OpportunitySort })}>
        <SelectTrigger className="w-auto min-w-[168px]">
          <SelectValue placeholder="Sort" />
        </SelectTrigger>
        <SelectContent>
          {(Object.keys(SORT_LABEL) as OpportunitySort[]).map((sort) => (
            <SelectItem key={sort} value={sort}>
              {SORT_LABEL[sort]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={state.thesis ?? "any"}
        onValueChange={(value) => push({ thesis: value === "any" ? null : (value as ThesisState) })}
      >
        <SelectTrigger className="w-auto min-w-[140px]">
          <SelectValue placeholder="Thesis state" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="any">Any thesis state</SelectItem>
          {FILTERABLE_THESIS_STATES.map((thesisState) => (
            <SelectItem key={thesisState} value={thesisState}>
              {THESIS_STATE_LABEL[thesisState]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={state.action ?? "any"}
        onValueChange={(value) =>
          push({ action: value === "any" ? null : (value as DecisionGuidanceAction) })
        }
      >
        <SelectTrigger className="w-auto min-w-[160px]">
          <SelectValue placeholder="Wavjor suggests" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="any">Any suggestion</SelectItem>
          {FILTERABLE_ACTIONS.map((action) => (
            <SelectItem key={action} value={action}>
              {DECISION_ACTION_LABEL[action]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={state.risk ?? "any"}
        onValueChange={(value) =>
          push({ risk: value === "any" ? null : (value as OpportunitiesUrlState["risk"]) })
        }
      >
        <SelectTrigger className="w-auto min-w-[140px]">
          <SelectValue placeholder="Risk alignment" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="any">Any risk fit</SelectItem>
          <SelectItem value="ALIGNED">Aligned</SelectItem>
          <SelectItem value="NOT_ALIGNED_WITH_YOUR_RISK_PROFILE">Not aligned</SelectItem>
          <SelectItem value="UNKNOWN">Unknown</SelectItem>
        </SelectContent>
      </Select>

      <Select
        value={state.quality ?? "any"}
        onValueChange={(value) =>
          push({ quality: value === "any" ? null : (value as SetupQualityBand) })
        }
      >
        <SelectTrigger className="w-auto min-w-[150px]">
          <SelectValue placeholder="Setup quality" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="any">Any setup quality</SelectItem>
          {FILTERABLE_QUALITY_BANDS.map((band) => (
            <SelectItem key={band} value={band}>
              {SETUP_QUALITY_BAND_LABEL[band]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
