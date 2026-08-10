"use server";

import { resolveSession } from "@/lib/session";
import { DEV_PREVIEW_USER } from "@/lib/dev-preview";
import { getBackgroundIntelligenceForUser } from "@/features/background-intelligence/service";
import {
  EMPTY_BACKGROUND_INTELLIGENCE,
  type BackgroundIntelligenceForDashboard,
} from "@/features/background-intelligence/types";

/**
 * The one Dashboard-facing entry point into Background Intelligence.
 * `userId` is always re-derived server-side from the real session — never
 * accepted as a client argument. An unauthenticated, non-preview caller
 * gets the same honest empty shape a brand-new user with no history would
 * see, never an error thrown across the action boundary.
 */
export async function getBackgroundIntelligenceAction(): Promise<BackgroundIntelligenceForDashboard> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) return EMPTY_BACKGROUND_INTELLIGENCE;

  const userId = user?.id ?? DEV_PREVIEW_USER.id;
  return getBackgroundIntelligenceForUser(userId);
}
