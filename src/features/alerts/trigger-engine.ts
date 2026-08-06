import "server-only";
import { resolveSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { getQuotes, type MarketQuote } from "@/lib/market-data";
import { formatCurrency, formatPercent } from "@/lib/utils";
import { buildHolding, type PortfolioHolding } from "@/lib/mock-portfolio-data";
import {
  getPortfolioIntelligence,
  getWatchlistIntelligence,
} from "@/features/personal-intelligence/service";
import type {
  PortfolioIntelligence,
  WatchlistIntelligence,
} from "@/features/personal-intelligence/types";
import type { AlertType } from "@/types/database.types";
import type { AppNotification } from "@/lib/mock-notifications-data";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

type EvaluableRule = {
  id: string;
  symbol: string;
  alert_type: AlertType;
  target_value: number;
  condition_met: boolean;
  alert_name: string | null;
};

export type AlertCheckResult = {
  /** Newly created notifications from this run — the caller (a client "Refresh" button, or a page's own hydration) merges these directly into `useNotificationsStore` rather than relying on a stale read. */
  newNotifications: AppNotification[];
  /** Rules whose `condition_met`/`last_triggered_at` changed this run, for merging into `useAlertsStore` the same way. */
  updatedRules: {
    id: string;
    conditionMet: boolean;
    lastTriggered: string | null;
    triggeredToday: boolean;
  }[];
};

function evaluateCondition(alertType: AlertType, targetValue: number, quote: MarketQuote): boolean {
  switch (alertType) {
    case "price_above":
      return quote.price >= targetValue;
    case "price_below":
      return quote.price <= targetValue;
    case "percent_change":
      return Math.abs(quote.changePercent) >= targetValue;
    default:
      return false;
  }
}

function buildNotification(
  rule: EvaluableRule,
  quote: MarketQuote,
): { title: string; message: string } {
  const label = rule.alert_name || rule.symbol;
  const price = formatCurrency(quote.price, { currency: quote.currency });

  switch (rule.alert_type) {
    case "price_above":
      return {
        title: `${label} crossed above target`,
        message: `${rule.symbol} is now ${price}, above your ${formatCurrency(rule.target_value, { currency: quote.currency })} target.`,
      };
    case "price_below":
      return {
        title: `${label} crossed below target`,
        message: `${rule.symbol} is now ${price}, below your ${formatCurrency(rule.target_value, { currency: quote.currency })} target.`,
      };
    case "percent_change":
      return {
        title: `${label} moved ${formatPercent(quote.changePercent)}`,
        message: `${rule.symbol} moved ${formatPercent(quote.changePercent)} today, past your ${rule.target_value}% threshold.`,
      };
  }
}

/**
 * The real Alert Trigger Engine. Runs entirely within the caller's own
 * request (a page load or the manual "Refresh" button) — there is no
 * cron/background job in this project, so this is the closest honest
 * equivalent: a server-side callable check, not a client-side poll and not
 * a fabricated always-on service. See `refreshAlerts()` (`features/alerts/
 * actions.ts`) for the client-triggered "use server" wrapper, and
 * `/alerts` + `/dashboard`'s Server Components for where this runs
 * automatically on page load.
 *
 * Batches one `getQuotes()` call for every *unique* symbol across all of a
 * user's enabled price alerts — 3 alerts on AAPL still cost one quote
 * fetch, and `getQuotes()`'s own 60s cache means back-to-back checks (e.g.
 * visiting /alerts right after /dashboard) don't re-hit FMP at all.
 *
 * Duplicate protection + reset semantics (`condition_met`): a condition
 * only creates a notification on the false→true *edge* — while it stays
 * true across repeated checks, nothing new is written. The moment it goes
 * false again, `condition_met` resets, so the *next* true crossing fires
 * again. This is a deliberate "reusable" alert (matches the existing UI's
 * manual Enable/Disable switch — the system never silently disables a rule
 * after firing).
 */
export async function runAlertCheckForSession(): Promise<AlertCheckResult> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user || isPreview) {
    return { newNotifications: [], updatedRules: [] };
  }

  const { data: rows } = await supabase
    .from("alert_rules")
    .select("id, symbol, alert_type, target_value, condition_met, alert_name")
    .eq("user_id", user.id)
    .eq("category", "price")
    .eq("enabled", true)
    .not("symbol", "is", null)
    .not("alert_type", "is", null)
    .not("target_value", "is", null);

  const rules = (rows ?? []).filter(
    (row): row is EvaluableRule =>
      row.symbol !== null && row.alert_type !== null && row.target_value !== null,
  );

  if (rules.length === 0) {
    return { newNotifications: [], updatedRules: [] };
  }

  const uniqueSymbols = Array.from(new Set(rules.map((rule) => rule.symbol)));
  const quotes = await getQuotes(uniqueSymbols);

  const newNotifications: AppNotification[] = [];
  const updatedRules: AlertCheckResult["updatedRules"] = [];

  for (const rule of rules) {
    const quote = quotes.get(rule.symbol);
    if (!quote) continue;

    const conditionNowMet = evaluateCondition(rule.alert_type, Number(rule.target_value), quote);

    if (conditionNowMet && !rule.condition_met) {
      const notification = await fireAlert(supabase, user.id, rule, quote);
      if (notification) newNotifications.push(notification);
      updatedRules.push({
        id: rule.id,
        conditionMet: true,
        lastTriggered: "Just now",
        triggeredToday: true,
      });
    } else if (!conditionNowMet && rule.condition_met) {
      await supabase.from("alert_rules").update({ condition_met: false }).eq("id", rule.id);
      updatedRules.push({
        id: rule.id,
        conditionMet: false,
        lastTriggered: null,
        triggeredToday: false,
      });
    }
  }

  return { newNotifications, updatedRules };
}

async function fireAlert(
  supabase: SupabaseServerClient,
  userId: string,
  rule: EvaluableRule,
  quote: MarketQuote,
): Promise<AppNotification | null> {
  const { title, message } = buildNotification(rule, quote);

  const { data: inserted } = await supabase
    .from("notifications")
    .insert({
      user_id: userId,
      type: "price_alert",
      title,
      message,
      symbol: rule.symbol,
      alert_rule_id: rule.id,
    })
    .select("*")
    .single();

  await supabase
    .from("alert_rules")
    .update({
      condition_met: true,
      last_triggered_at: new Date().toISOString(),
      triggered_today: true,
    })
    .eq("id", rule.id);

  if (!inserted) return null;

  return {
    id: inserted.id,
    type: inserted.type,
    title: inserted.title,
    message: inserted.message,
    symbol: inserted.symbol,
    alertRuleId: inserted.alert_rule_id,
    read: inserted.read,
    createdAt: inserted.created_at,
  };
}

/**
 * Personal Intelligence → Alerts bridge. Reuses `getPortfolioIntelligence`/
 * `getWatchlistIntelligence` (`features/personal-intelligence/service.ts`)
 * for every risk/concentration/movement decision — this file adds no new
 * threshold math of its own, only the "turn an already-computed condition
 * into a real `alert_rules`/`notifications` row" plumbing, generalizing the
 * same edge-trigger pattern `runAlertCheckForSession` above uses for price
 * alerts.
 *
 * `alert_rules` has no natural unique key for "this specific AI-detected
 * condition" beyond its own `id`, so `alert_name` (a free nullable text
 * column, unused by `"portfolio-risk"` rows until now — see
 * `mock-alerts-data.ts`) doubles as a stable machine identity
 * (`personal-intelligence:<kind>[:<symbol-or-label>]`). Every query below is
 * scoped by the caller's own `userId`, so this can never read or write
 * another user's rules.
 */

/** Mirrors `hooks/use-live-portfolio.ts`'s identical fallback baseline — used only if a live USDTRY quote genuinely can't be resolved. */
const FALLBACK_USDTRY = 34.5;

type PersonalAlertCandidate = {
  alertName: string;
  targetLabel: string;
  metricLabel: string;
  symbol: string | null;
};

/**
 * Portfolio risk/concentration candidates — the portfolio-wide
 * diversification risk observation and the single dominant-holding
 * observation (if either is currently "risk" severity), plus any
 * category-level concentration currently at "risk" severity. All three are
 * read directly off `getPortfolioIntelligence`'s own output; this function
 * only re-identifies *which* observation produced each, it makes no new
 * threshold decision.
 */
function buildPortfolioRiskAlertCandidates(
  intelligence: PortfolioIntelligence,
): PersonalAlertCandidate[] {
  const candidates: PersonalAlertCandidate[] = [];

  const diversificationRisk = intelligence.riskObservations.find(
    (observation) =>
      observation.severity === "risk" && observation.label === "Elevated concentration risk",
  );
  if (diversificationRisk) {
    candidates.push({
      alertName: "personal-intelligence:diversification",
      targetLabel: "Portfolio",
      metricLabel: `Portfolio diversification has fallen into a high-risk range. ${diversificationRisk.description}`,
      symbol: null,
    });
  }

  const singleHoldingRisk = intelligence.riskObservations.find(
    (observation) =>
      observation.severity === "risk" && observation.label !== "Elevated concentration risk",
  );
  if (singleHoldingRisk) {
    // The observation's own label is display text, not a structured field —
    // recover the actual symbol the same way `computeRiskObservations`
    // picked it in the first place (highest `weightPercent` mover), rather
    // than parsing the label string.
    const dominantHolding = [...intelligence.topContributors, ...intelligence.topDetractors].sort(
      (a, b) => b.weightPercent - a.weightPercent,
    )[0];
    const symbol = dominantHolding?.symbol ?? null;
    candidates.push({
      alertName: symbol
        ? `personal-intelligence:single-holding:${symbol}`
        : "personal-intelligence:single-holding",
      targetLabel: symbol ?? "Portfolio",
      metricLabel: `One holding represents a significant portion of your portfolio. ${singleHoldingRisk.description}`,
      symbol,
    });
  }

  const categoryRisk = intelligence.concentration.find((insight) => insight.severity === "risk");
  if (categoryRisk) {
    candidates.push({
      alertName: `personal-intelligence:concentration:${categoryRisk.label}`,
      targetLabel: categoryRisk.label,
      metricLabel: `${categoryRisk.label} allocation has reached a high concentration level. ${categoryRisk.description}`,
      symbol: null,
    });
  }

  return candidates;
}

/**
 * Watchlist movement candidates — the single strongest gainer and single
 * strongest loser, already thresholded/sorted by `getWatchlistIntelligence`
 * (its existing 3%+ significant-move bar). Capped to one of each so a
 * volatile watchlist can't flood `/alerts` with a row per symbol.
 */
function buildWatchlistAlertCandidates(
  intelligence: WatchlistIntelligence,
): PersonalAlertCandidate[] {
  const candidates: PersonalAlertCandidate[] = [];

  for (const mover of [intelligence.positiveMovers[0], intelligence.negativeMovers[0]]) {
    if (!mover) continue;
    candidates.push({
      alertName: `personal-intelligence:watchlist-movement:${mover.symbol}`,
      targetLabel: mover.symbol,
      metricLabel: `A watched asset has moved beyond the significant-movement threshold: ${mover.symbol} moved ${formatPercent(mover.changePercent)} today.`,
      symbol: mover.symbol,
    });
  }

  return candidates;
}

/**
 * Reads this session's own portfolio/watchlist directly from Supabase (same
 * query shape as `(app)/layout.tsx`'s `loadShellData`/`use-live-portfolio.ts`,
 * just run server-side here since `getPortfolioIntelligence` needs
 * live-priced holdings and this file has no client hook to borrow them
 * from). Skips the portfolio/watchlist call entirely when there's nothing
 * to evaluate, rather than calling either service with an empty input.
 */
async function buildPersonalAlertCandidates(
  supabase: SupabaseServerClient,
  userId: string,
): Promise<PersonalAlertCandidate[]> {
  const candidates: PersonalAlertCandidate[] = [];

  const { data: portfolio } = await supabase
    .from("portfolios")
    .select("id, cash_balance")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (portfolio) {
    const { data: holdingRows } = await supabase
      .from("portfolio_holdings")
      .select("symbol, name, quantity, purchase_price, current_price, currency, asset_type")
      .eq("portfolio_id", portfolio.id);

    if (holdingRows && holdingRows.length > 0) {
      const symbols = holdingRows.map((row) => row.symbol);
      const needsUsdTry = holdingRows.some((row) => row.currency === "TRY");
      const quotes = await getQuotes(needsUsdTry ? [...symbols, "USDTRY"] : symbols);

      const holdings: PortfolioHolding[] = holdingRows.map((row) =>
        buildHolding({
          symbol: row.symbol,
          name: row.name,
          shares: Number(row.quantity),
          avgPrice: Number(row.purchase_price),
          currentPrice: quotes.get(row.symbol)?.price ?? Number(row.current_price),
          currency: row.currency,
          assetType: row.asset_type,
        }),
      );
      const exchangeRates: Record<string, number> = needsUsdTry
        ? { TRY: quotes.get("USDTRY")?.price ?? FALLBACK_USDTRY }
        : {};

      const portfolioIntelligence = getPortfolioIntelligence({
        holdings,
        cashBalance: Number(portfolio.cash_balance),
        exchangeRates,
      });
      candidates.push(...buildPortfolioRiskAlertCandidates(portfolioIntelligence));
    }
  }

  const { data: watchlistRows } = await supabase
    .from("watchlist_items")
    .select("symbol")
    .eq("user_id", userId);
  const watchlistSymbols = (watchlistRows ?? []).map((row) => row.symbol);

  if (watchlistSymbols.length > 0) {
    const watchlistIntelligence = await getWatchlistIntelligence({ symbols: watchlistSymbols });
    candidates.push(...buildWatchlistAlertCandidates(watchlistIntelligence));
  }

  return candidates;
}

async function firePersonalAlert(
  supabase: SupabaseServerClient,
  userId: string,
  ruleId: string,
  candidate: PersonalAlertCandidate,
): Promise<AppNotification | null> {
  const { data: inserted } = await supabase
    .from("notifications")
    .insert({
      user_id: userId,
      type: "system",
      title: candidate.targetLabel,
      message: candidate.metricLabel,
      symbol: candidate.symbol,
      alert_rule_id: ruleId,
    })
    .select("*")
    .single();

  await supabase
    .from("alert_rules")
    .update({
      condition_met: true,
      last_triggered_at: new Date().toISOString(),
      triggered_today: true,
    })
    .eq("id", ruleId);

  if (!inserted) return null;

  return {
    id: inserted.id,
    type: inserted.type,
    title: inserted.title,
    message: inserted.message,
    symbol: inserted.symbol,
    alertRuleId: inserted.alert_rule_id,
    read: inserted.read,
    createdAt: inserted.created_at,
  };
}

/**
 * The Personal Alerts check — same "one callable check per page load/manual
 * refresh, no cron" shape as `runAlertCheckForSession` above, generalized
 * from a single `alert_type` evaluation to arbitrary named conditions via
 * `alert_name`. Edge-trigger + reset semantics are identical: a condition
 * only creates a notification on the false→true transition (first-ever
 * detection is the same transition, from a freshly-inserted `condition_met:
 * false` row); a condition that's no longer present resets its rule's
 * `condition_met` so the next true crossing can fire again — this is what
 * stops the same alert from re-firing on every page load while a condition
 * remains unchanged, matching `runAlertCheckForSession`'s own duplicate-
 * protection comment above.
 */
export async function runPersonalAlertCheckForSession(): Promise<AlertCheckResult> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user || isPreview) {
    return { newNotifications: [], updatedRules: [] };
  }

  const candidates = await buildPersonalAlertCandidates(supabase, user.id);

  const { data: existingRows } = await supabase
    .from("alert_rules")
    .select("id, alert_name, condition_met")
    .eq("user_id", user.id)
    .eq("category", "portfolio-risk")
    .eq("is_ai_generated", true)
    .not("alert_name", "is", null);

  const existingByName = new Map(
    (existingRows ?? []).map((row) => [row.alert_name as string, row]),
  );
  const candidateNames = new Set(candidates.map((candidate) => candidate.alertName));

  const newNotifications: AppNotification[] = [];
  const updatedRules: AlertCheckResult["updatedRules"] = [];

  for (const candidate of candidates) {
    const existing = existingByName.get(candidate.alertName);

    if (!existing) {
      const { data: created } = await supabase
        .from("alert_rules")
        .insert({
          user_id: user.id,
          category: "portfolio-risk",
          target_label: candidate.targetLabel,
          metric_label: candidate.metricLabel,
          notification_method: "push",
          is_ai_generated: true,
          alert_name: candidate.alertName,
          symbol: candidate.symbol,
          condition_met: false,
        })
        .select("id")
        .single();
      if (!created) continue;

      const notification = await firePersonalAlert(supabase, user.id, created.id, candidate);
      if (notification) newNotifications.push(notification);
      updatedRules.push({
        id: created.id,
        conditionMet: true,
        lastTriggered: "Just now",
        triggeredToday: true,
      });
      continue;
    }

    if (!existing.condition_met) {
      const notification = await firePersonalAlert(supabase, user.id, existing.id, candidate);
      if (notification) newNotifications.push(notification);
      updatedRules.push({
        id: existing.id,
        conditionMet: true,
        lastTriggered: "Just now",
        triggeredToday: true,
      });
    }
  }

  for (const row of existingRows ?? []) {
    if (row.condition_met && row.alert_name && !candidateNames.has(row.alert_name)) {
      await supabase.from("alert_rules").update({ condition_met: false }).eq("id", row.id);
      updatedRules.push({
        id: row.id,
        conditionMet: false,
        lastTriggered: null,
        triggeredToday: false,
      });
    }
  }

  return { newNotifications, updatedRules };
}
