import Link from "next/link";
import { Check, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { HeroShowcase } from "@/components/marketing/hero-showcase";
import { FeatureGrid } from "@/components/marketing/feature-grid";
import { RevealOnScroll } from "@/components/marketing/reveal-on-scroll";
import { DynamicWord } from "@/components/marketing/dynamic-word";
import { cn } from "@/lib/utils";

const GRADIENT_HEADING =
  "bg-linear-to-r from-foreground via-foreground/80 to-gold bg-clip-text text-transparent";

const STANDARD_FEATURES = [
  "Multi-asset watchlist",
  "Basic portfolio tracking",
  "Market overview & sector data",
  "Email alerts",
];

const PRO_FEATURES = [
  "Everything in Standard",
  "AI Health Score & HHI concentration analysis",
  "Tactical rebalancing signals",
  "Real-time stress test simulator",
  "Unlimited smart alerts (price + AI-generated)",
  "Priority support",
];

export default function MarketingPage() {
  return (
    <div className="flex flex-col">
      <section id="ai-engine" className="relative overflow-hidden px-6 pt-20 pb-16">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="bg-gold/[0.08] animate-glow-pulse absolute top-0 left-1/2 h-[36rem] w-[60rem] -translate-x-1/2 -translate-y-1/3 rounded-full blur-[140px]" />
          <div className="bg-primary/[0.12] animate-glow-pulse absolute top-1/4 -left-32 h-[26rem] w-[26rem] rounded-full blur-[120px] [animation-delay:1.3s]" />
          <div className="bg-accent/[0.18] animate-glow-pulse absolute top-1/3 -right-32 h-[26rem] w-[26rem] rounded-full blur-[120px] [animation-delay:2.6s]" />
        </div>

        <div className="relative mx-auto flex max-w-4xl flex-col items-center gap-6 text-center">
          <span
            style={{ animationDelay: "0ms" }}
            className="animate-in fade-in slide-in-from-bottom-2 border-gold/20 bg-gold/10 text-gold inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium duration-700"
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            AI-powered financial intelligence
          </span>
          <h1
            style={{ animationDelay: "100ms" }}
            className="animate-in fade-in slide-in-from-bottom-2 font-heading text-5xl leading-tight font-bold text-balance duration-700 sm:text-6xl"
          >
            Track, Analyze &amp; AI-Optimize Your <DynamicWord />
          </h1>
          <p
            style={{ animationDelay: "200ms" }}
            className="animate-in fade-in slide-in-from-bottom-2 text-muted-foreground max-w-2xl text-lg text-balance duration-700"
          >
            Unified tracking for BIST, US Stocks, and Crypto. Powered by real-time AI risk scoring,
            interactive stress testing, and automated rebalancing alerts.
          </p>
          <div
            style={{ animationDelay: "300ms" }}
            className="animate-in fade-in slide-in-from-bottom-2 mt-2 flex flex-wrap items-center justify-center gap-3 duration-700"
          >
            <div className="group relative">
              <span
                aria-hidden="true"
                className="from-gold animate-glow-pulse pointer-events-none absolute -inset-1 rounded-full bg-linear-to-r to-[color-mix(in_oklch,var(--gold)_80%,white)] opacity-40 blur-md transition-opacity duration-500 group-hover:opacity-80"
              />
              <Button
                size="lg"
                render={<Link href="/signup" />}
                className="from-gold to-gold text-gold-foreground relative overflow-hidden bg-linear-to-r via-[color-mix(in_oklch,var(--gold)_85%,white)] font-semibold shadow-lg transition-transform duration-300 hover:scale-[1.03] active:scale-[0.98]"
              >
                <span
                  aria-hidden="true"
                  className="animate-shimmer-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-linear-to-r from-transparent via-white/50 to-transparent"
                />
                <span className="relative">Get Early Access</span>
              </Button>
            </div>
          </div>
        </div>

        <div className="relative mx-auto mt-12 w-full max-w-6xl">
          <HeroShowcase />
        </div>
      </section>

      <section id="features" className="mx-auto w-full max-w-5xl px-6 pb-24">
        <div className="mb-10 flex flex-col items-center gap-2 text-center">
          <p className="text-muted-foreground text-xs font-medium tracking-widest uppercase">
            Why Wavjor
          </p>
          <h2 className={cn("font-heading text-3xl font-bold", GRADIENT_HEADING)}>
            Built for serious portfolios
          </h2>
        </div>
        <FeatureGrid />
      </section>

      <section id="pricing" className="mx-auto w-full max-w-5xl px-6 pb-24">
        <div className="mb-10 flex flex-col items-center gap-2 text-center">
          <p className="text-muted-foreground text-xs font-medium tracking-widest uppercase">
            Pricing
          </p>
          <h2 className={cn("font-heading text-3xl font-bold", GRADIENT_HEADING)}>
            Start free, upgrade for the AI engine
          </h2>
        </div>
        <div className="mx-auto grid max-w-3xl grid-cols-1 gap-6 sm:grid-cols-2">
          <RevealOnScroll delay={0}>
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Standard</CardTitle>
                <CardDescription>Core portfolio tracking, no cost.</CardDescription>
                <p className="pt-2">
                  <span className="text-3xl font-bold">$0</span>
                  <span className="text-muted-foreground text-sm"> / month</span>
                </p>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <ul className="flex flex-col gap-2">
                  {STANDARD_FEATURES.map((feature) => (
                    <li
                      key={feature}
                      className="text-muted-foreground flex items-center gap-2 text-sm"
                    >
                      <Check className="text-gain size-4 shrink-0" aria-hidden="true" />
                      {feature}
                    </li>
                  ))}
                </ul>
                <Button variant="outline" disabled>
                  Get Started
                </Button>
              </CardContent>
            </Card>
          </RevealOnScroll>

          <RevealOnScroll delay={150}>
            <Card className="ring-gold/40 from-gold/[0.06] via-card to-card relative bg-linear-to-br shadow-lg ring-2">
              <Badge variant="ai" className="absolute -top-3 left-1/2 -translate-x-1/2">
                Recommended
              </Badge>
              <CardHeader>
                <CardTitle className="text-lg">Pro AI</CardTitle>
                <CardDescription>Full AI-powered portfolio intelligence.</CardDescription>
                <p className="pt-2">
                  <span className="text-gold text-glow-gold text-3xl font-bold">$49</span>
                  <span className="text-muted-foreground text-sm"> / month</span>
                </p>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <ul className="flex flex-col gap-2">
                  {PRO_FEATURES.map((feature) => (
                    <li key={feature} className="flex items-center gap-2 text-sm">
                      <Check className="text-gold size-4 shrink-0" aria-hidden="true" />
                      {feature}
                    </li>
                  ))}
                </ul>
                <Button disabled>Join Beta</Button>
              </CardContent>
            </Card>
          </RevealOnScroll>
        </div>
      </section>
    </div>
  );
}
