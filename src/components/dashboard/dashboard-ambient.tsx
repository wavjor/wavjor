/**
 * Final Design Implementation Pass — replaces the previous three-blob,
 * constantly-breathing "cinematic" background (which read as decorative
 * noise, not the calm/premium/restrained direction this pass asks for)
 * with a single, static, very subtle vignette — depth without motion or
 * spectacle. No JS, no client state, no animation loop.
 */
export function DashboardAmbient() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      style={{
        background:
          "radial-gradient(80% 50% at 50% 0%, color-mix(in oklch, var(--primary) 5%, transparent), transparent 70%)",
      }}
    />
  );
}
