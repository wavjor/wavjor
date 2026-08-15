"use client";

import { useEffect } from "react";

/**
 * Observability/Reliability V1 (Phase 16) — the outermost safety net: only
 * triggers when an error escapes every route-level `error.tsx` AND the root
 * layout itself (font loading, ThemeProvider, NextIntlClientProvider). Next
 * replaces the entire document when this renders, so it must supply its own
 * `<html>`/`<body>` and cannot depend on globals.css, Tailwind utility
 * classes, or any provider from the root layout actually working — all of
 * those are exactly what might have just failed. Inline styles only.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled root-level error:", error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "1rem",
          fontFamily: "system-ui, -apple-system, sans-serif",
          backgroundColor: "#0a0e14",
          color: "#f5f5f5",
          textAlign: "center",
          padding: "2rem",
        }}
      >
        <p style={{ fontSize: "1.125rem", fontWeight: 600, margin: 0 }}>
          Wavjor hit an unexpected error
        </p>
        <p style={{ fontSize: "0.875rem", color: "#9ca3af", margin: 0, maxWidth: "28rem" }}>
          Something went wrong loading the app. Try again, or reload the page if that doesn&apos;t
          help.
        </p>
        <button
          onClick={reset}
          style={{
            marginTop: "0.5rem",
            padding: "0.5rem 1.25rem",
            borderRadius: "9999px",
            border: "1px solid #374151",
            background: "#1a2030",
            color: "#f5f5f5",
            fontSize: "0.875rem",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Try again
        </button>
      </body>
    </html>
  );
}
