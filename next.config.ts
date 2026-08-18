import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

/**
 * Security V1 (Phase 17) — response headers applied to every route.
 * Deliberately the well-understood, essentially-never-break-anything subset
 * (clickjacking/MIME-sniffing/referrer/feature-permission hardening).
 *
 * A full Content-Security-Policy is intentionally NOT included here: Next's
 * inline hydration scripts and this app's dynamic Tailwind-driven inline
 * styles (e.g. `global-error.tsx`) require careful nonce/hash management to
 * avoid silently breaking the app, and that needs live browser verification
 * this environment doesn't have access to (same blocker as the Opportunities
 * crash investigation) — building a CSP blind, unable to confirm it doesn't
 * break rendering, would be a real production risk. Deferred, not skipped.
 */
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  // Navigation Migration V1 (Phase 8) — the old Dashboard/Watchlist/
  // Opportunities/Activity routes are superseded by Today/Radar/Radar/
  // History respectively. Redirected (not deleted) so bookmarks and old
  // links still resolve; `permanent: false` (307) since the product is
  // still pre-launch and this mapping could still change before a real
  // release. The old page files are deliberately left in place.
  async redirects() {
    return [
      { source: "/dashboard", destination: "/today", permanent: false },
      { source: "/watchlist", destination: "/radar", permanent: false },
      { source: "/opportunities", destination: "/radar", permanent: false },
      { source: "/activity", destination: "/history", permanent: false },
    ];
  },
};

// Internationalization / Language Infrastructure V1 (Phase 12) — cookie-based
// locale resolution (`src/i18n/request.ts`), deliberately NOT the `[locale]`
// URL-segment mode: every existing route stays at its exact current path,
// no navigation architecture change.
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
