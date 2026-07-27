import { ExternalLink, Radio } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";

/**
 * `<Analytics />` (from `@vercel/analytics/next`, wired in the root layout)
 * is live and sending real pageview beacons — but reading aggregated
 * numbers back into this app requires Vercel's Web Analytics REST API,
 * which needs a project-scoped API token this app doesn't have configured.
 * Rather than fabricate visitor counts, this card is honest about that and
 * links out to the real dashboard instead. Swap this for a live-numbers
 * card once a `VERCEL_ANALYTICS_TOKEN` (or equivalent) is available server-side.
 */
export function TrafficAnalyticsCard() {
  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Radio className="text-primary size-4 shrink-0" aria-hidden="true" />
          Live visitor & traffic metrics
        </CardTitle>
        <CardDescription>
          Tracked via Vercel Analytics (pageview beacon active in the app shell). Aggregated
          numbers aren&apos;t embedded here yet — that requires a Vercel Web Analytics API token
          this project isn&apos;t configured with. View real-time and historical traffic directly
          in the Vercel dashboard for now.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <a
          href="https://vercel.com/dashboard"
          target="_blank"
          rel="noreferrer"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Open Vercel Dashboard
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
      </CardContent>
    </Card>
  );
}
