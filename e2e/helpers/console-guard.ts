import type { Page } from "@playwright/test";

/**
 * Authenticated Production UI Verification System, section F — every
 * production spec attaches this BEFORE navigating, and asserts
 * `assertNoIssues()` at the end. This is the mechanism the task exists to
 * add: real UI bugs in this app have previously shown up ONLY in the
 * browser console (a `.length` crash on an unguarded property, a React
 * hydration mismatch) — invisible to server-side rendering checks, health
 * endpoints, or unit tests that never mount the real component tree.
 */

export type CapturedIssue = {
  kind: "console-error" | "page-error" | "api-request-failed";
  text: string;
};

/**
 * Known-harmless browser noise this app is allowed to emit. Kept empty by
 * default on purpose: a real regression should be loud, not silently
 * swallowed by an overbroad allowlist. Add an entry here ONLY with a
 * one-line reason, e.g.:
 *   { pattern: /ResizeObserver loop/, reason: "benign browser layout-timing warning, not a real error" }
 */
const ALLOWLIST: { pattern: RegExp; reason: string }[] = [];

function isAllowlisted(text: string): boolean {
  return ALLOWLIST.some(({ pattern }) => pattern.test(text));
}

/**
 * Attaches console/pageerror/request listeners to `page` and returns the
 * mutable array they append to — call `assertNoIssues(issues)` at the end
 * of a test (or in an `afterEach`) to fail on anything captured.
 *
 * `api-request-failed` is scoped to this app's OWN `/api/` routes only —
 * third-party beacon/analytics failures (fonts, Vercel Insights, etc.) are
 * noise this app doesn't control and shouldn't fail a UI verification
 * suite over.
 */
export function attachConsoleGuard(page: Page): CapturedIssue[] {
  const issues: CapturedIssue[] = [];

  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (isAllowlisted(text)) return;
    issues.push({ kind: "console-error", text });
  });

  page.on("pageerror", (error) => {
    // Covers uncaught exceptions AND React's production hydration-mismatch
    // errors (React error #418/#423/#425 surface here, not as console.error).
    if (isAllowlisted(error.message)) return;
    issues.push({ kind: "page-error", text: error.stack ?? error.message });
  });

  page.on("requestfailed", (request) => {
    const url = request.url();
    if (!url.includes("/api/")) return;
    const failure = request.failure();
    issues.push({
      kind: "api-request-failed",
      text: `${request.method()} ${url} — ${failure?.errorText ?? "unknown failure"}`,
    });
  });

  page.on("response", (response) => {
    const url = response.url();
    if (!url.includes("/api/")) return;
    if (response.status() < 500) return;
    issues.push({
      kind: "api-request-failed",
      text: `${response.request().method()} ${url} — HTTP ${response.status()}`,
    });
  });

  return issues;
}

export function assertNoIssues(issues: CapturedIssue[], context: string): void {
  if (issues.length === 0) return;
  const summary = issues.map((issue) => `  [${issue.kind}] ${issue.text}`).join("\n");
  throw new Error(`Unexpected client-side error(s) captured during "${context}":\n${summary}`);
}
