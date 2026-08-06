"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Check, CheckCircle2, Loader2, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { resendVerificationEmail } from "@/features/auth/actions";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AuthAlert } from "@/components/auth/auth-alert";

const RESEND_COOLDOWN_SECONDS = 60;
const SESSION_POLL_INTERVAL_MS = 5000;
const REDIRECT_DELAY_MS = 1200;

type ResendStatus = "idle" | "sending" | "sent";

export function VerifyEmailCard({ email }: { email: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [resendStatus, setResendStatus] = useState<ResendStatus>("idle");
  const [cooldown, setCooldown] = useState(0);
  const [verified, setVerified] = useState(false);
  const [liveMessage, setLiveMessage] = useState("");
  const sentTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevCooldownRef = useRef(0);

  // Tick the resend cooldown down to zero, one second at a time.
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  // Announce the moment resending becomes available again, without
  // spamming assistive tech with a live region that updates every second.
  useEffect(() => {
    if (prevCooldownRef.current === 1 && cooldown === 0) {
      setLiveMessage("You can now resend the verification email.");
    }
    prevCooldownRef.current = cooldown;
  }, [cooldown]);

  useEffect(() => {
    return () => {
      if (sentTimeoutRef.current) clearTimeout(sentTimeoutRef.current);
    };
  }, []);

  // Poll (lightly) for a session so a link clicked in another tab signs
  // this tab in automatically, without the user needing to refresh.
  useEffect(() => {
    if (verified) return;

    const supabase = createClient();
    let cancelled = false;
    let inFlight = false;

    async function checkSession() {
      if (inFlight || document.hidden) return;
      inFlight = true;
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!cancelled && user) {
          setVerified(true);
          setLiveMessage("Email verified. Redirecting to your dashboard.");
        }
      } catch {
        // Transient network hiccup (or no live Supabase project yet) — retry next tick.
      } finally {
        inFlight = false;
      }
    }

    checkSession();
    const interval = setInterval(checkSession, SESSION_POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [verified]);

  // Client-side redirect once verified — no full page reload.
  useEffect(() => {
    if (!verified) return;
    const timeout = setTimeout(() => router.push("/dashboard"), REDIRECT_DELAY_MS);
    return () => clearTimeout(timeout);
  }, [verified, router]);

  function handleResend() {
    if (isPending || cooldown > 0) return;

    setResendStatus("sending");
    startTransition(async () => {
      const result = await resendVerificationEmail({ email });
      if ("error" in result) {
        setResendStatus("idle");
        toast.error(result.error);
        return;
      }

      toast.success("Verification email sent — check your inbox.");
      setResendStatus("sent");
      setLiveMessage("Verification email sent.");
      setCooldown(RESEND_COOLDOWN_SECONDS);
      if (sentTimeoutRef.current) clearTimeout(sentTimeoutRef.current);
      sentTimeoutRef.current = setTimeout(() => setResendStatus("idle"), 2000);
    });
  }

  const liveRegion = (
    <span className="sr-only" role="status" aria-live="polite">
      {liveMessage}
    </span>
  );

  if (verified) {
    return (
      <>
        {liveRegion}
        <Card className="animate-in fade-in zoom-in-95 duration-300">
          <CardHeader className="items-center text-center">
            <div className="bg-primary/10 text-primary mb-1 flex size-14 items-center justify-center rounded-full">
              <CheckCircle2
                className="animate-in zoom-in-50 size-7 duration-500"
                aria-hidden="true"
              />
            </div>
            <CardTitle role="heading" aria-level={1} className="text-xl">
              Email verified
            </CardTitle>
            <CardDescription>Taking you to your dashboard…</CardDescription>
          </CardHeader>
        </Card>
      </>
    );
  }

  const resendDisabled = isPending || cooldown > 0;

  return (
    <>
      {liveRegion}
      <Card>
        <CardHeader className="items-center text-center">
          <div className="bg-primary/10 text-primary mb-1 flex size-12 items-center justify-center rounded-full">
            <MailCheck className="size-6" aria-hidden="true" />
          </div>
          <CardTitle role="heading" aria-level={1} className="text-xl">
            Verify your email
          </CardTitle>
          <CardDescription className="text-balance">
            We&apos;ve sent a verification email to:
          </CardDescription>
          <p className="bg-muted text-foreground rounded-md px-3 py-1.5 text-sm font-medium break-all">
            {email}
          </p>
          <p className="text-muted-foreground text-sm text-balance">
            Click the link in that email to activate your account. You&apos;ll be signed in
            automatically and taken straight to your dashboard — no need to come back and log in.
          </p>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <AuthAlert variant="success">Verification email sent — check your inbox.</AuthAlert>
          <div className="flex flex-col items-center gap-2">
            <Button
              type="button"
              onClick={handleResend}
              disabled={resendDisabled}
              aria-label={
                cooldown > 0
                  ? `Resend verification email, available in ${cooldown} seconds`
                  : "Resend verification email"
              }
              className="w-full"
            >
              {isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Sending...
                </>
              ) : resendStatus === "sent" ? (
                <>
                  <Check className="size-4" aria-hidden="true" />
                  Email sent
                </>
              ) : cooldown > 0 ? (
                `Resend in ${cooldown}s`
              ) : (
                "Resend verification email"
              )}
            </Button>
            <p className="text-muted-foreground h-4 text-xs" aria-hidden={cooldown === 0}>
              {cooldown > 0 ? `You can resend another email in ${cooldown}s...` : null}
            </p>
          </div>
          <Button variant="outline" className="w-full" render={<Link href="/signup" />}>
            Change email
          </Button>
          <Button variant="ghost" className="w-full" render={<Link href="/login" />}>
            Back to login
          </Button>
        </CardContent>
      </Card>

      <section aria-labelledby="verify-help-heading" className="text-sm">
        <h2 id="verify-help-heading" className="font-heading text-foreground mb-2 font-medium">
          Didn&apos;t receive the email?
        </h2>
        <ul className="text-muted-foreground list-inside list-disc space-y-1">
          <li>Check your spam folder</li>
          <li>Check the Promotions tab (Gmail)</li>
          <li>Wait a minute — delivery can be delayed</li>
          <li>Make sure the email address is correct</li>
        </ul>
      </section>
    </>
  );
}
