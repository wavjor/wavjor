/** The thin top highlight line every auth Card shares — was duplicated inline in each form. */
export function AuthCardAccent() {
  return (
    <span
      aria-hidden="true"
      className="via-primary/60 pointer-events-none absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent to-transparent"
    />
  );
}
