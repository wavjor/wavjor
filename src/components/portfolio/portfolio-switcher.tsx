"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { buildHolding } from "@/lib/mock-portfolio-data";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { createPortfolio, getPortfolioHoldings } from "@/features/portfolio/actions";
import { createPortfolioSchema, type CreatePortfolioInput } from "@/features/portfolio/schema";

/**
 * Switching doesn't re-run `useLivePortfolio`'s own fetch — it directly
 * hydrates the same store that hook reads (`setHoldings`/`setCashBalance`),
 * same as the initial shell hydration, so Dashboard/`/portfolio` both pick
 * up the newly-active portfolio without a second data path to keep in sync.
 */
export function PortfolioSwitcher() {
  const portfolios = usePortfolioStore((state) => state.portfolios);
  const activePortfolioId = usePortfolioStore((state) => state.activePortfolioId);
  const isSwitching = usePortfolioStore((state) => state.isSwitching);
  const setIsSwitching = usePortfolioStore((state) => state.setIsSwitching);
  const setActivePortfolio = usePortfolioStore((state) => state.setActivePortfolio);
  const setHoldings = usePortfolioStore((state) => state.setHoldings);
  const setCashBalance = usePortfolioStore((state) => state.setCashBalance);
  const addPortfolio = usePortfolioStore((state) => state.addPortfolio);

  const [isCreateOpen, setCreateOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreatePortfolioInput>({
    resolver: zodResolver(createPortfolioSchema),
    defaultValues: { name: "", description: "" },
  });

  const active = portfolios.find((portfolio) => portfolio.id === activePortfolioId);

  async function handleSwitch(id: string) {
    if (id === activePortfolioId || isSwitching) return;
    setIsSwitching(true);
    const result = await getPortfolioHoldings(id);
    setIsSwitching(false);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }

    setActivePortfolio(id);
    setCashBalance(result.cashBalance);
    setHoldings(
      result.holdings.map((holding) =>
        buildHolding({
          symbol: holding.symbol,
          name: holding.name,
          shares: holding.quantity,
          avgPrice: holding.purchasePrice,
          currentPrice: holding.currentPrice,
          currency: holding.currency,
          assetType: holding.assetType,
        }),
      ),
    );
  }

  function onCreateSubmit(data: CreatePortfolioInput) {
    startTransition(async () => {
      const result = await createPortfolio(data);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }

      addPortfolio({ ...result.portfolio, cashBalance: 0 });
      setActivePortfolio(result.portfolio.id);
      setHoldings([]);
      setCashBalance(0);
      toast.success(`"${result.portfolio.name}" created.`);
      setCreateOpen(false);
      reset();
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="outline" disabled={isSwitching} className="gap-2">
              <span className="max-w-40 truncate">
                {isSwitching ? "Switching..." : (active?.name ?? "Select portfolio")}
              </span>
              <ChevronsUpDown
                className="text-muted-foreground size-3.5 shrink-0"
                aria-hidden="true"
              />
            </Button>
          }
        />
        <DropdownMenuContent align="start" className="min-w-56">
          {portfolios.map((portfolio) => (
            <DropdownMenuItem key={portfolio.id} onClick={() => handleSwitch(portfolio.id)}>
              <Check
                className={cn(
                  "size-3.5",
                  portfolio.id === activePortfolioId ? "opacity-100" : "opacity-0",
                )}
                aria-hidden="true"
              />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{portfolio.name}</span>
                {portfolio.description && (
                  <span className="text-muted-foreground truncate text-xs">
                    {portfolio.description}
                  </span>
                )}
              </div>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setCreateOpen(true)}>
            <Plus className="size-3.5" aria-hidden="true" />
            New portfolio
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={isCreateOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <form onSubmit={handleSubmit(onCreateSubmit)} className="flex flex-col gap-4" noValidate>
            <DialogHeader>
              <DialogTitle>New portfolio</DialogTitle>
              <DialogDescription>
                Track a separate set of holdings, e.g. &ldquo;Long Term&rdquo; or
                &ldquo;Crypto&rdquo;.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="portfolio-name">Name</Label>
              <Input id="portfolio-name" autoFocus {...register("name")} />
              {errors.name && <p className="text-destructive text-sm">{errors.name.message}</p>}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="portfolio-description">Description (optional)</Label>
              <Input
                id="portfolio-description"
                placeholder="Long-term holdings"
                {...register("description")}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Creating..." : "Create portfolio"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
