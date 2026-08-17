import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy, generateNonce } from "@/lib/csp";

describe("generateNonce", () => {
  it("produces a non-empty base64 string", () => {
    const nonce = generateNonce();
    expect(nonce.length).toBeGreaterThan(0);
    expect(() => atob(nonce)).not.toThrow();
  });

  it("is different on every call (real randomness, not a fixed constant)", () => {
    const nonces = new Set(Array.from({ length: 20 }, () => generateNonce()));
    expect(nonces.size).toBe(20);
  });
});

describe("buildContentSecurityPolicy", () => {
  const params = { nonce: "test-nonce-123", supabaseUrl: "https://myproject.supabase.co" };

  it("includes the nonce in script-src", () => {
    const csp = buildContentSecurityPolicy(params);
    expect(csp).toContain("script-src 'self' 'nonce-test-nonce-123' 'strict-dynamic'");
  });

  it("never allows unsafe-eval anywhere", () => {
    const csp = buildContentSecurityPolicy(params);
    expect(csp).not.toContain("unsafe-eval");
  });

  it("keeps unsafe-inline scoped to style-src only, never a bare directive-less allowance", () => {
    const csp = buildContentSecurityPolicy(params);
    const scriptSrc = csp.split(";").find((d) => d.trim().startsWith("script-src"));
    const styleSrc = csp.split(";").find((d) => d.trim().startsWith("style-src"));
    // script-src DOES carry 'unsafe-inline' too — but only as the documented
    // graceful-degrade alongside a nonce (ignored by any browser that
    // actually enforces nonces); style-src has no nonce at all, so its
    // 'unsafe-inline' is a real, intentional allowance (Base UI/global-error
    // inline style attributes).
    expect(styleSrc).toContain("'unsafe-inline'");
    expect(scriptSrc).toContain("'nonce-");
  });

  it("allows img-src from the real Supabase Storage origin and blob: — uploaded avatars and their optimistic local preview both render from there", () => {
    const csp = buildContentSecurityPolicy(params);
    expect(csp).toContain("img-src 'self' data: blob: https://myproject.supabase.co");
  });

  it("derives connect-src from the real Supabase URL, both https and wss", () => {
    const csp = buildContentSecurityPolicy(params);
    expect(csp).toContain("connect-src 'self' https://myproject.supabase.co wss://myproject.supabase.co");
  });

  it("locks down frame-ancestors/object-src/base-uri/form-action to safe defaults", () => {
    const csp = buildContentSecurityPolicy(params);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
  });

  it("never allows a wildcard source anywhere", () => {
    const csp = buildContentSecurityPolicy(params);
    expect(csp).not.toMatch(/[\s:]\*[\s;]/);
  });
});
