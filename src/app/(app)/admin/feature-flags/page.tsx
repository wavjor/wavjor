import type { Metadata } from "next";
import { SectionHeader } from "@/components/ui/section-header";
import { getFeatureFlags } from "@/features/admin/data";
import { FeatureFlagsPanel } from "@/components/admin/feature-flags-panel";

export const metadata: Metadata = { title: "Admin · Feature Flags · Wavjor" };

export default async function AdminFeatureFlagsPage() {
  const flags = await getFeatureFlags();

  return (
    <div className="flex flex-col gap-4">
      <SectionHeader
        eyebrow="Release control"
        title="Feature flags"
        description="A flag key not listed here evaluates to disabled everywhere it's checked (see feature-flags/evaluator.ts) — create it below to start a rollout."
      />
      <FeatureFlagsPanel flags={flags} />
    </div>
  );
}
