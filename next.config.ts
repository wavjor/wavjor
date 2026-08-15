import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const nextConfig: NextConfig = {/* config options here */};

// Internationalization / Language Infrastructure V1 (Phase 12) — cookie-based
// locale resolution (`src/i18n/request.ts`), deliberately NOT the `[locale]`
// URL-segment mode: every existing route stays at its exact current path,
// no navigation architecture change.
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
