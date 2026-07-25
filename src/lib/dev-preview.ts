/**
 * Dev-only bypass so the (app) shell — dashboard, sidebar, topbar, settings —
 * can be reviewed before a real Supabase project is linked.
 *
 * Gated on NODE_ENV, not just the opt-in flag: Next.js hard-codes NODE_ENV to
 * "production" for every production build/deploy, so this check statically
 * evaluates to `false` and is dead-code-eliminated from production bundles
 * even if NEXT_PUBLIC_DEV_PREVIEW were accidentally left set to "true".
 */
export const isDevPreviewEnabled =
  process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_DEV_PREVIEW === "true";

export const DEV_PREVIEW_USER = {
  id: "00000000-0000-0000-0000-000000000000",
  email: "demo@wavjor.dev",
};

export const DEV_PREVIEW_PROFILE = {
  full_name: "Demo User",
};
