// Pure modules only — service.ts / persistence.ts / repository.ts are
// server-only and must be imported directly by server code, never
// re-exported through a barrel a Client Component could reach.
export * from "@/features/signal-engine/types";
export * from "@/features/signal-engine/evidence";
export * from "@/features/signal-engine/freshness";
export * from "@/features/signal-engine/direction";
export * from "@/features/signal-engine/strength";
export * from "@/features/signal-engine/action-direction";
export * from "@/features/signal-engine/horizon";
export * from "@/features/signal-engine/invalidation";
export * from "@/features/signal-engine/compliance";
export * from "@/features/signal-engine/assessment";
export * from "@/features/signal-engine/history";
export * from "@/features/signal-engine/lifecycle";
export * from "@/features/signal-engine/in-memory-repository";
