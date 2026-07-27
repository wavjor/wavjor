import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { AIHealthHero } from "@/components/ai-analysis/ai-health-hero";
import { MarketSentimentSection } from "@/components/ai-analysis/market-sentiment-section";
import { TacticalSignals } from "@/components/ai-analysis/tactical-signals";
import { StressTestSimulator } from "@/components/ai-analysis/stress-test-simulator";
import { SimulationBar } from "@/components/ai-analysis/simulation-bar";

export const metadata: Metadata = { title: "AI Analysis Engine" };

export default function AIAnalysisPage() {
  return (
    <div className="flex flex-col gap-8 pb-24">
      <PageHeader
        title="AI Analysis Engine"
        description="Your portfolio and the market, continuously analyzed — nothing here is manual."
      />
      <AIHealthHero />
      <TacticalSignals />
      <MarketSentimentSection />
      <StressTestSimulator />
      <SimulationBar />
    </div>
  );
}
