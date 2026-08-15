# Billing / Business Model Readiness V1 — Phase 20 Report

## Audit

`components/settings/billing-overview.tsx` — billing is a deliberate, already well-built simulation: "Upgrade to Pro" shows a real confirmation dialog with the real $49/month price, explicitly labels itself "This is a demo confirmation — no payment will be charged," and flips local component state only (never writes `profiles.plan`). "Manage billing" shows an honest "no live billing provider is connected yet" toast instead of a fake redirect. `.env.example` already documents the exact Stripe env vars this integration will need (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`), commented out, under "Stripe (Phase 5)" — consistent with `CLAUDE.md`'s own "Stripe (planned)" note. `SubscriptionPlan` (`free`/`pro`/`enterprise`) already exists as a real, used type (`admin`'s plan-distribution stat, `updateUserPlan` action).

Checked whether the simulated upgrade should at least persist to `profiles.plan` for consistency: it deliberately should not — nothing else in the app currently gates any feature on `plan`, and persisting a demo click as a real "pro" row would make `/admin`'s plan-distribution stat (Phase 15) report fabricated paying users, which is a strictly worse outcome than the current honest simulation.

## Why nothing else was built

Real checkout/subscription lifecycle wiring requires a Stripe account and live API keys (**STOP_CONDITION: PAYMENT_PROVIDER_REQUIRED**) and real pricing/trial/proration decisions (**STOP_CONDITION: PRICING_DECISION_REQUIRED**) — both explicit stop conditions for this run, not engineering choices. Building webhook handlers or checkout-session scaffolding against events/flows that can't be tested end-to-end without real credentials would be speculative, not readiness.

## Status: DEFERRED — audited, found already-honest and correctly scoped; real integration requires a payment-provider decision from you.
