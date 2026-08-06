import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AUTH_SUBMIT_BUTTON_CLASS } from "@/components/auth/auth-styles";

/**
 * The shimmer-sweep + spinner submit button shared by every auth form — was
 * previously only on Login/Signup, leaving Reset/Update password with a
 * plain default button and no loading spinner despite having the same
 * pending-state logic.
 */
export function AuthSubmitButton({
  isPending,
  pendingLabel,
  children,
}: {
  isPending: boolean;
  pendingLabel: string;
  children: React.ReactNode;
}) {
  return (
    <Button type="submit" disabled={isPending} className={AUTH_SUBMIT_BUTTON_CLASS}>
      {!isPending && (
        <span
          aria-hidden="true"
          className="animate-shimmer-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-linear-to-r from-transparent via-white/50 to-transparent"
        />
      )}
      <span className="relative inline-flex items-center gap-1.5">
        {isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
        {isPending ? pendingLabel : children}
      </span>
    </Button>
  );
}
