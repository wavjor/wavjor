import Link from "next/link";
import { Sparkline } from "@/components/dashboard/sparkline";
import { WavjorMark } from "@/components/shared/wavjor-mark";

const decorativeSeries = [40, 44, 42, 48, 46, 52, 50, 58, 55, 62, 60, 68, 65, 72, 70, 78];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-background flex min-h-svh">
      <div className="from-sidebar to-background relative hidden w-1/2 flex-col justify-between overflow-hidden bg-linear-to-br p-10 lg:flex">
        <Link href="/" className="flex items-center gap-2">
          <WavjorMark className="text-primary size-6" />
          <span className="font-serif text-2xl tracking-tight">Wavjor</span>
        </Link>
        <div className="flex flex-col gap-6">
          <p className="font-serif text-4xl leading-tight font-normal text-balance">
            Markets, portfolios, and AI insight — in one calm view.
          </p>
          <p className="text-muted-foreground max-w-sm text-sm">
            Wavjor brings equities, crypto, and AI-generated commentary together so you can read the
            market without the noise.
          </p>
        </div>
        <Sparkline
          data={decorativeSeries}
          strokeClassName="text-primary"
          className="h-24 opacity-60"
        />
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-6 p-6 md:p-10">
        <Link href="/" className="flex items-center gap-2 self-center lg:hidden">
          <WavjorMark className="text-primary size-5" />
          <span className="font-serif text-xl tracking-tight">Wavjor</span>
        </Link>
        <div className="flex w-full max-w-sm flex-col gap-6">{children}</div>
      </div>
    </div>
  );
}
