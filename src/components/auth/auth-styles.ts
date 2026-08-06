/**
 * Shared visual language for every `(auth)` form — previously duplicated
 * (or, worse, silently diverged: `reset-password-form.tsx`/
 * `update-password-form.tsx` used a plain default `Card`/`Input` while
 * `login-form.tsx`/`signup-form.tsx` had this "glass" treatment hardcoded
 * locally) across four separate form components on the same auth-layout
 * background. One shared source now, so the four forms can't drift again.
 */
export const AUTH_CARD_CLASS =
  "bg-card/70 relative overflow-hidden shadow-2xl shadow-black/50 ring-white/10 backdrop-blur-xl";

export const AUTH_FIELD_CLASS =
  "h-10 rounded-lg border-white/10 bg-background/40 px-3.5 py-2 backdrop-blur-sm transition-all duration-200 hover:border-white/20 hover:bg-background/60 focus-visible:border-primary/50 focus-visible:bg-background/80 focus-visible:shadow-[0_0_20px_-6px_var(--primary)] focus-visible:ring-4 focus-visible:ring-primary/15";

export const AUTH_LABEL_CLASS = "text-muted-foreground text-xs font-medium tracking-wide uppercase";

export const AUTH_SUBMIT_BUTTON_CLASS =
  "from-primary to-primary relative w-full overflow-hidden bg-linear-to-r via-[color-mix(in_oklch,var(--primary)_85%,white)] font-semibold shadow-[0_4px_20px_-4px_var(--primary)] transition-all duration-300 hover:scale-[1.01] hover:shadow-[0_6px_28px_-2px_var(--primary)] active:scale-[0.99]";
