/**
 * Pure-CSS atmospheric background for the Dashboard — three large, heavily
 * blurred, low-opacity color fields (indigo/primary, Wavjor cyan, opportunity
 * purple) that breathe very slowly (`animate-ambient-breathe`, 10s, distinct
 * from the smaller/faster `animate-glow-pulse` used for icon halos). No JS,
 * no client state — this never needs to react to anything, so it stays a
 * server component and costs nothing in the client bundle. Rendered once at
 * the top of `dashboard/page.tsx`, absolutely positioned behind all content.
 */
export function DashboardAmbient() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="bg-primary/[0.10] animate-ambient-breathe absolute -top-32 right-[-10%] size-[560px] rounded-full blur-[140px]" />
      <div
        style={{ animationDelay: "2.5s" }}
        className="bg-intelligence/[0.10] animate-ambient-breathe absolute top-[420px] left-[-8%] size-[520px] rounded-full blur-[140px]"
      />
      <div
        style={{ animationDelay: "5s" }}
        className="bg-opportunity/[0.07] animate-ambient-breathe absolute top-[900px] right-[5%] size-[480px] rounded-full blur-[140px]"
      />
    </div>
  );
}
