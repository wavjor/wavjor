"use client";

import Link from "next/link";
import { Search, SearchX } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useUIStore } from "@/stores/ui-store";

/**
 * Styled replacement for Next's raw `notFound()` 404 screen — shown when
 * `getAssetDetail()` returns null (FMP has no profile or quote for this
 * symbol, e.g. an invalid ticker or an unsupported one on this plan).
 * Client component because the "Search" action opens the global command
 * palette (Zustand `ui-store`), which a Server Component can't touch
 * directly.
 */
export function AssetNotFound() {
  const setSearchOpen = useUIStore((state) => state.setSearchOpen);

  return (
    <div className="flex flex-col gap-6">
      <div className="bg-card/70 border-border/40 flex flex-col items-center rounded-xl border py-16 shadow-md backdrop-blur-xl">
        <EmptyState
          icon={SearchX}
          title="We couldn't find detailed data for this asset."
          description="The symbol may be invalid, or it isn't supported on this data provider's current plan."
          action={
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              <Link href="/assets" className={buttonVariants({ variant: "outline" })}>
                Back to Asset Explorer
              </Link>
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className={buttonVariants({ variant: "default" })}
              >
                <Search className="size-4" aria-hidden="true" />
                Search
              </button>
            </div>
          }
        />
      </div>
    </div>
  );
}
