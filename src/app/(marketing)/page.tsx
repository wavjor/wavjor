import Link from "next/link";
import { BarChart3, ShieldCheck, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MarketOverviewCard } from "@/components/dashboard/market-overview-card";
import { AIInsightCard } from "@/components/dashboard/ai-insight-card";
import { mockMarketOverview } from "@/lib/mock-dashboard-data";

const features = [
  {
    icon: BarChart3,
    title: "Markets, unified",
    description:
      "Equities and crypto in one watchlist, with charts that stay legible even on a busy day.",
  },
  {
    icon: Sparkles,
    title: "AI that explains, not just predicts",
    description:
      "Every insight comes with plain-language context, and a clear reminder that it's not financial advice.",
  },
  {
    icon: ShieldCheck,
    title: "Built for the long game",
    description:
      "Role-based access, audit logging, and real authentication from day one — not bolted on later.",
  },
];

export default function MarketingPage() {
  return (
    <div className="flex flex-col">
      <section className="mx-auto flex max-w-4xl flex-col items-center gap-6 px-6 pt-20 pb-16 text-center">
        <p className="text-muted-foreground text-xs font-medium tracking-widest uppercase">
          AI-powered market analytics
        </p>
        <h1 className="font-serif text-5xl leading-tight text-balance sm:text-6xl">
          Markets, portfolios, and AI insight — in one calm view.
        </h1>
        <p className="text-muted-foreground max-w-xl text-lg text-balance">
          Wavjor tracks equities and crypto side by side, and uses AI to explain what&apos;s moving
          — so you spend less time parsing noise and more time understanding your portfolio.
        </p>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
          <Button size="lg" render={<Link href="/signup" />}>
            Get started free
          </Button>
          <Button size="lg" variant="outline" render={<Link href="/login" />}>
            Log in
          </Button>
        </div>
      </section>

      <section className="mx-auto w-full max-w-5xl px-6 pb-20">
        <div className="border-border bg-card/40 rounded-2xl border p-2 shadow-2xl shadow-black/20 sm:p-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <MarketOverviewCard instruments={mockMarketOverview.slice(0, 4)} />
            <AIInsightCard />
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-5xl px-6 pb-24">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {features.map((feature) => (
            <Card key={feature.title}>
              <CardHeader>
                <span className="bg-primary/10 text-primary mb-2 flex size-9 items-center justify-center rounded-lg">
                  <feature.icon className="size-4.5" />
                </span>
                <CardTitle>{feature.title}</CardTitle>
                <CardDescription>{feature.description}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
