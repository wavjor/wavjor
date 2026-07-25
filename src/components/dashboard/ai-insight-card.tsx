import { Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AI_DISCLAIMER, mockAiInsight } from "@/lib/mock-dashboard-data";

export function AIInsightCard() {
  return (
    <Card className="col-span-full">
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="bg-gold/15 text-gold flex size-7 items-center justify-center rounded-full">
              <Sparkles className="size-4" />
            </span>
            <CardTitle>AI market insight</CardTitle>
          </div>
          <Badge variant="outline" className="border-gold/30 text-gold shrink-0">
            {mockAiInsight.generatedAt}
          </Badge>
        </div>
        <CardDescription>{AI_DISCLAIMER}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-foreground/90 text-sm leading-relaxed">{mockAiInsight.summary}</p>
        <ul className="flex flex-col gap-2">
          {mockAiInsight.highlights.map((highlight) => (
            <li key={highlight} className="text-muted-foreground flex items-start gap-2 text-sm">
              <span className="bg-gold mt-1.5 size-1 shrink-0 rounded-full" />
              {highlight}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
