import { cn } from "@/lib/utils";

/**
 * A small overlay indicator for icons (e.g. a topbar bell) — mirrors the
 * absolute-positioned overlay pattern already used by `AvatarBadge`.
 * Pass `dot` for a bare presence indicator, or `count` for a number.
 */
export function NotificationBadge({
  count,
  dot = false,
  max = 9,
  className,
}: {
  count?: number;
  dot?: boolean;
  max?: number;
  className?: string;
}) {
  if (!dot && (!count || count <= 0)) return null;

  return (
    <span
      className={cn(
        "bg-primary text-primary-foreground ring-background absolute -top-1 -right-1 z-10 flex items-center justify-center rounded-full ring-2 select-none",
        dot ? "size-2.5" : "min-w-4 px-1 text-[10px] leading-4 font-medium",
        className,
      )}
      aria-hidden="true"
    >
      {!dot && (count! > max ? `${max}+` : count)}
    </span>
  );
}
