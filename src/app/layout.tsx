import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { Analytics } from "@vercel/analytics/next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { headers } from "next/headers";
import { Toaster } from "@/components/ui/sonner";
import { env } from "@/lib/env";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Used sparingly for large brand/display moments (marketing hero, auth
// panel) — the product UI itself stays on Geist Sans throughout.
const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  metadataBase: new URL(env.NEXT_PUBLIC_APP_URL),
  title: "Wavjor",
  description: "AI-powered trading and investment analytics.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Internationalization V1 (Phase 12) — `getLocale()` reads the exact same
  // resolved locale `src/i18n/request.ts` computed for this request (cookie
  // -> Accept-Language -> default), so `<html lang>` and every translated
  // string agree. No `[locale]` URL segment — every route's path is
  // unchanged.
  const locale = await getLocale();
  // Security V1 Completion (Pre-Phase-31 pass) — `middleware.ts` forwards
  // the CSP nonce as a request header; `next-themes`' own anti-flash inline
  // script (a THIRD-PARTY inline script, not one of Next's own) needs it
  // explicitly — Next's automatic self-nonce-detection only covers scripts
  // Next itself injects. `undefined` in dev (no CSP applied there at all).
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${instrumentSerif.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <NextIntlClientProvider>
          <ThemeProvider
            attribute="class"
            defaultTheme="dark"
            enableSystem
            disableTransitionOnChange
            nonce={nonce}
          >
            {children}
            <Toaster />
          </ThemeProvider>
        </NextIntlClientProvider>
        <Analytics />
      </body>
    </html>
  );
}
