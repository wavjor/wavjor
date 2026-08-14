"use client";

import { RadarIntelligenceDrawer } from "@/components/dashboard/radar-intelligence-drawer";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";

/**
 * Action-First UX V1 Phase 51 — a thin Client Component wrapper so the dev
 * preview (a Server Component) can render the real `RadarIntelligenceDrawer`
 * forced open without passing a function prop across the server/client
 * boundary (Next.js RSC rule: event handlers can't serialize into a Client
 * Component from a Server Component). The `onOpenChange` no-op is defined
 * HERE, inside client code, never threaded in from the server.
 */
export function DrawerPreview({ presentation }: { presentation: RadarIntelligencePresentation }) {
  return <RadarIntelligenceDrawer presentation={presentation} open onOpenChange={() => {}} />;
}
