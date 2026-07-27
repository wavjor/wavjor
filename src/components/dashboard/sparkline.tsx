import { cn } from "@/lib/utils";

export function Sparkline({
  data,
  className,
  strokeClassName = "text-primary",
  animate = true,
}: {
  data: number[];
  className?: string;
  strokeClassName?: string;
  animate?: boolean;
}) {
  if (data.length < 2) return null;

  const width = 100;
  const height = 32;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;

  const points = data
    .map((value, index) => {
      const x = (index / (data.length - 1)) * width;
      const y = height - ((value - min) / range) * height;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={cn("h-8 w-full", className)}
      aria-hidden="true"
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={cn(strokeClassName, animate && "animate-draw-line")}
        style={animate ? { strokeDasharray: 1000, strokeDashoffset: 1000 } : undefined}
      />
    </svg>
  );
}
