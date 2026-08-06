"use client";

import * as React from "react";
import { Eye, EyeOff } from "lucide-react";

import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";

/**
 * A thin wrapper around the shared `Input` — no styling of its own beyond
 * making room for the toggle button, so a `PasswordInput` always matches
 * whatever `Input` treatment the surrounding form uses (pass the same
 * `className` you'd pass a plain `Input` in that context). Previously baked
 * in its own hardcoded glass/blur styling, which made password fields look
 * like a different component family from every other input in the app.
 */
function PasswordInput({ className, ...props }: React.ComponentProps<"input">) {
  const [visible, setVisible] = React.useState(false);

  return (
    <div className="relative">
      <Input type={visible ? "text" : "password"} className={cn("pr-9", className)} {...props} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="text-muted-foreground hover:text-foreground focus-visible:text-foreground focus-visible:ring-ring absolute inset-y-0 right-0 flex w-8 items-center justify-center rounded-r-lg outline-none focus-visible:ring-2"
        aria-label={visible ? "Hide password" : "Show password"}
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

export { PasswordInput };
