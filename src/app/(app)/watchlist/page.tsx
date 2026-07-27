import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { AddSymbolPopover } from "@/components/watchlist/add-symbol-popover";
import { WatchlistTable } from "@/components/watchlist/watchlist-table";

export const metadata: Metadata = { title: "Watchlist" };

export default function WatchlistPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Watchlist"
        description="Assets you're tracking — price, change, and AI sentiment at a glance."
        action={<AddSymbolPopover />}
      />
      <WatchlistTable />
    </div>
  );
}
