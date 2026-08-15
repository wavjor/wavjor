"use client";

import { useTransition } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { exportUserData } from "@/features/settings/actions";

/**
 * Settings/Account/User Data V1 (Phase 14) — data portability. Triggers a
 * client-side download of the JSON the server action builds; the download
 * itself never touches the network again after the action resolves.
 */
export function DataExportCard() {
  const [isPending, startTransition] = useTransition();

  function handleExport() {
    startTransition(async () => {
      const result = await exportUserData();
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      const blob = new Blob([result.json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `wavjor-data-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success("Your data export has started downloading.");
    });
  }

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle>Your data</CardTitle>
        <CardDescription>
          Download a copy of everything Wavjor stores for your account — profile, portfolios,
          watchlist, alerts, and notifications — as a JSON file.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button type="button" variant="outline" onClick={handleExport} disabled={isPending} className="gap-1.5">
          <Download className="size-3.5" aria-hidden="true" />
          {isPending ? "Preparing export..." : "Download my data"}
        </Button>
      </CardContent>
    </Card>
  );
}
