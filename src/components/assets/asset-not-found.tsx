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
      <div className="bg-card/70 shadow-md flex flex-col items-center rounded-xl border border-border/40 py-16 backdrop-blur-xl">
        <EmptyState
          icon={SearchX}
          title="Bu varlık için detaylı finansal veri bulunamadı."
          description="Sembol geçersiz olabilir veya bu veri sağlayıcı planında desteklenmiyor olabilir."
          action={
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              <Link href="/assets" className={buttonVariants({ variant: "outline" })}>
                Asset Explorer&apos;a Dön
              </Link>
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className={buttonVariants({ variant: "default" })}
              >
                <Search className="size-4" aria-hidden="true" />
                Arama Yap
              </button>
            </div>
          }
        />
      </div>
    </div>
  );
}
