import Link from "next/link";
import { cn } from "@/lib/utils";
import { buildOpportunitiesUrl, type OpportunitiesUrlState } from "@/features/opportunities/url-params";
import type { OpportunityScope } from "@/features/opportunities/types";

const SCOPE_TABS: { scope: OpportunityScope; label: string }[] = [
  { scope: "ALL", label: "All" },
  { scope: "FOR_YOU", label: "For You" },
  { scope: "BROADER", label: "Broader Opportunities" },
  { scope: "MARKET_WIDE", label: "Market Wide" },
];

/**
 * Phase 5's four top-level scopes as plain server-rendered links (no client
 * JS required to change scope) — reading `state` from the current URL is
 * enough to know which tab is active; `buildOpportunitiesUrl` always drops
 * `cursor` and the other filters stay untouched when only `scope` changes.
 */
export function OpportunityScopeTabs({ state }: { state: OpportunitiesUrlState }) {
  return (
    <div className="border-border/50 flex flex-wrap gap-1 border-b">
      {SCOPE_TABS.map(({ scope, label }) => {
        const isActive = state.scope === scope;
        return (
          <Link
            key={scope}
            href={buildOpportunitiesUrl(state, { scope })}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "relative px-3 py-2.5 text-sm font-medium transition-colors",
              isActive
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground/80",
            )}
          >
            {label}
            {isActive && (
              <span className="bg-intelligence absolute right-3 bottom-0 left-3 h-0.5 rounded-full" />
            )}
          </Link>
        );
      })}
    </div>
  );
}
