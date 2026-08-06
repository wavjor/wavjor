import { WavjorLogo } from "@/components/brand";

export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-background relative flex min-h-svh flex-col items-center justify-center gap-8 overflow-hidden p-6 md:p-10">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-20 [background:radial-gradient(circle_at_50%_38%,color-mix(in_oklch,var(--primary)_22%,transparent),transparent_60%)]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 [background-image:linear-gradient(to_right,color-mix(in_oklch,var(--foreground)_12%,transparent)_1px,transparent_1px),linear-gradient(to_bottom,color-mix(in_oklch,var(--foreground)_12%,transparent)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_center,black_40%,transparent_80%)] [background-size:40px_40px] [-webkit-mask-image:radial-gradient(ellipse_at_center,black_40%,transparent_80%)]"
      />
      <WavjorLogo href="/" size="lg" animateIn />
      <div className="flex w-full flex-col items-center gap-6">{children}</div>
    </div>
  );
}
