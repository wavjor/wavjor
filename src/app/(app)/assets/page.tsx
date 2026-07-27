import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { AssetExplorer } from "@/components/assets/asset-explorer";

export const metadata: Metadata = { title: "Asset Explorer" };

export default function AssetsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Asset Explorer"
        description="Search and screen assets with AI-scored sentiment."
      />
      <AssetExplorer />
    </div>
  );
}
