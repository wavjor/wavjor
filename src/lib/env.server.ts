import "server-only";
import { z } from "zod";

const serverEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  // Named VITE_FMP_API_KEY (not a Next.js convention — no NEXT_PUBLIC_
  // prefix needed or wanted here) because that's the name it was set under
  // in .env.local; kept as-is to avoid a needless rename. Optional: the
  // Market Data Service falls back to simulated quotes when this is unset.
  VITE_FMP_API_KEY: z.string().min(1).optional(),
  // Selects the AI Analysis Engine's provider (features/ai-analysis/service.ts).
  // Defaults to "deterministic" — the only provider actually implemented —
  // so leaving this unset (or misconfigured) never breaks the app.
  // "openai" is scaffolded but throws until a future phase implements it.
  AI_PROVIDER: z.enum(["deterministic", "openai"]).default("deterministic"),
  // Both optional — the deterministic provider (default) needs neither.
  // OPENAI_API_KEY is required only once AI_PROVIDER=openai is actually
  // selected; `lib/openai-client.ts` throws a clean, caught error if it's
  // missing at that point rather than crashing here at parse time.
  // OPENAI_CHAT_MODEL is Ask Wavjor's single source of truth for which
  // OpenAI model to call — `lib/openai-client.ts`'s `OPENAI_DEFAULT_MODEL`
  // is the only fallback if this is unset; no other file should hardcode a
  // model name.
  OPENAI_API_KEY: z.string().min(1).optional(),
  OPENAI_CHAT_MODEL: z.string().min(1).optional(),
  // Phase 5E — Macro Intelligence's FRED (Federal Reserve Bank of St.
  // Louis) adapter. Optional: `features/macro-intelligence/fred-adapter.ts`
  // degrades every fetch to `null` (no network attempt) when unset, so
  // `IntelligenceFacts.macroFacts` simply comes back empty rather than
  // failing anything. Never fetched/committed as a real value here.
  FRED_API_KEY: z.string().min(1).optional(),
  // Runtime Trigger + Bootstrap Hooks phase — the shared secret
  // `api/internal/orchestration/run/route.ts` checks (constant-time,
  // hash-compared) before invoking `runDueOrchestration()`. Optional at
  // parse time (a local dev environment with no background trigger
  // configured shouldn't fail to boot) but the ROUTE itself fails closed
  // when this is unset: an absent secret means NO request can ever
  // authenticate, in every environment including production, never an
  // accidentally-open trigger.
  ORCHESTRATION_INTERNAL_SECRET: z.string().min(1).optional(),
});

export const serverEnv = serverEnvSchema.parse({
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  VITE_FMP_API_KEY: process.env.VITE_FMP_API_KEY,
  AI_PROVIDER: process.env.AI_PROVIDER,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  OPENAI_CHAT_MODEL: process.env.OPENAI_CHAT_MODEL,
  FRED_API_KEY: process.env.FRED_API_KEY,
  ORCHESTRATION_INTERNAL_SECRET: process.env.ORCHESTRATION_INTERNAL_SECRET,
});
