/**
 * Security V1 Completion (Pre-Phase-31 pass) — Content-Security-Policy.
 * Pure string-building, zero I/O, so it's testable without a request/edge
 * runtime. `middleware.ts` is the only caller — it generates the nonce and
 * sets both the request header (so a future custom `<script>`/`<style>`
 * tag could read it via `headers()`) and the response header (which is
 * what Next.js itself scans to self-apply the nonce to its OWN
 * framework-injected inline scripts — the documented mechanism, not a
 * hand-rolled one).
 *
 * Real inventory this policy is built from (verified by reading the actual
 * code, not assumed):
 * - No `next/image` usage anywhere in this app (grepped) and no remote
 *   `images.remotePatterns` configured — beyond `'self' data:` (a data: URI
 *   is used for the favicon/small inline assets Next itself may emit),
 *   `img-src` also needs: the Supabase Storage origin, since uploaded
 *   profile avatars (`features/settings/actions.ts`'s `uploadAvatar`)
 *   render as a plain `<img src>` pointing at `{supabaseUrl}/storage/v1/
 *   object/public/avatars/...`; and the `blob:` scheme, since
 *   `profile-form.tsx`'s optimistic local preview renders the just-picked
 *   file via `URL.createObjectURL()` before the real upload resolves.
 *   Omitting either silently blocks the avatar from ever rendering (caught
 *   live via authenticated production E2E across two separate runs: first
 *   the stored-URL image failed with CSP as its failure reason, then —
 *   after fixing that — the `blob:` preview did too; `AvatarFallback`
 *   masked both as "just still showing initials").
 * - Fonts are `next/font/google` (Geist/Geist Mono/Instrument Serif) —
 *   self-hosted by Next at build time, never fetched from
 *   fonts.googleapis.com at runtime — `font-src 'self'` is sufficient.
 * - `@vercel/analytics`'s default script/endpoint are both same-origin
 *   relative paths (`/_vercel/insights/*`) unless `scriptSrc`/`endpoint`
 *   props override them (this app doesn't) — no external analytics domain
 *   needed.
 * - The browser Supabase client (`lib/supabase/client.ts`) talks directly
 *   to `NEXT_PUBLIC_SUPABASE_URL` for auth/PostgREST, so that origin (both
 *   `https:` and `wss:` — the JS client provisions a Realtime connection
 *   even though this app never calls `.channel()`, so `wss:` is included
 *   defensively rather than assumed unnecessary) must be in `connect-src`.
 * - FMP is never called from the client (server-only proxy routes,
 *   confirmed by Security V1's own audit) — no FMP domain needed anywhere.
 * - `global-error.tsx` uses React inline `style={{...}}` (it cannot depend
 *   on globals.css/Tailwind — see its own doc comment) and Base UI's
 *   floating-element positioning (Select/Dialog/DropdownMenu) sets inline
 *   `style` attributes too — `style-src` needs `'unsafe-inline'`.
 *   `script-src` does NOT: with a nonce present, CSP2+ browsers ignore
 *   `'unsafe-inline'` for scripts entirely (per spec) — it's kept only as
 *   the documented graceful-degrade for browsers that don't understand
 *   nonces at all, never a real weakening on any browser that actually
 *   enforces this policy's script nonce.
 */

export function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function buildContentSecurityPolicy(params: { nonce: string; supabaseUrl: string }): string {
  const supabaseOrigin = new URL(params.supabaseUrl).origin;
  const supabaseWsOrigin = supabaseOrigin.replace(/^https:/, "wss:");

  const directives = [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${params.nonce}' 'strict-dynamic' 'unsafe-inline'`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob: ${supabaseOrigin}`,
    `font-src 'self'`,
    `connect-src 'self' ${supabaseOrigin} ${supabaseWsOrigin}`,
    `frame-ancestors 'none'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `upgrade-insecure-requests`,
  ];
  return directives.join("; ");
}
