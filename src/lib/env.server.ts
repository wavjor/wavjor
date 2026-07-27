import "server-only";
import { z } from "zod";

const serverEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  // Named VITE_FMP_API_KEY (not a Next.js convention — no NEXT_PUBLIC_
  // prefix needed or wanted here) because that's the name it was set under
  // in .env.local; kept as-is to avoid a needless rename. Optional: the
  // Market Data Service falls back to simulated quotes when this is unset.
  VITE_FMP_API_KEY: z.string().min(1).optional(),
});

export const serverEnv = serverEnvSchema.parse({
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  VITE_FMP_API_KEY: process.env.VITE_FMP_API_KEY,
});
