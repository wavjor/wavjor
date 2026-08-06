import { AlertCircle, CheckCircle2 } from "lucide-react";

import { cn } from "@/lib/utils";

const VARIANT_STYLES = {
  error: {
    box: "border-destructive/20 bg-destructive/10 text-destructive",
    chip: "bg-destructive/15 text-destructive",
  },
  success: {
    box: "border-gain/20 bg-gain/10 text-gain",
    chip: "bg-gain/15 text-gain",
  },
} as const;

export function AuthAlert({
  variant,
  children,
  className,
}: {
  variant: "error" | "success";
  children: React.ReactNode;
  className?: string;
}) {
  const Icon = variant === "error" ? AlertCircle : CheckCircle2;
  const styles = VARIANT_STYLES[variant];

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={cn(
        "animate-in fade-in slide-in-from-top-1 flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm backdrop-blur-sm duration-300",
        styles.box,
        className,
      )}
    >
      <span
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full",
          styles.chip,
        )}
      >
        <Icon className="size-3.5" aria-hidden="true" />
      </span>
      <span className="pt-0.5 leading-snug">{children}</span>
    </div>
  );
}
