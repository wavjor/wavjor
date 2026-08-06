// Ensures `lib/env.server.ts` and `lib/env.ts`'s module-level zod parses
// (both run at import time, not lazily) never fail just because a test
// imported a module that transitively reaches them (e.g. the deterministic
// provider imports `lib/market-data.ts`, which imports the public env)
// without a real Supabase project configured. Only sets what each schema
// actually requires — every AI-specific var stays optional/defaulted.
const REQUIRED_TEST_ENV: Record<string, string> = {
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  NEXT_PUBLIC_SUPABASE_URL: "https://test.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key",
};

for (const [key, value] of Object.entries(REQUIRED_TEST_ENV)) {
  if (!process.env[key]) {
    process.env[key] = value;
  }
}
