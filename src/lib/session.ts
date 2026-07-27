import "server-only";
import { createClient } from "@/lib/supabase/server";
import { isDevPreviewEnabled } from "@/lib/dev-preview";
import type { User } from "@supabase/supabase-js";

export type SessionResult =
  | { user: User; isPreview: false; supabase: Awaited<ReturnType<typeof createClient>> }
  | { user: null; isPreview: boolean; supabase: Awaited<ReturnType<typeof createClient>> };

/**
 * The one place "is there a real session, and if not, should this fall
 * back to the dev-preview demo account" gets decided. A real session
 * always wins over dev-preview, even if `NEXT_PUBLIC_DEV_PREVIEW=true` is
 * left on — dev-preview only activates when there's genuinely no session.
 * Every server component/action that used to branch on
 * `isDevPreviewEnabled` directly should go through this instead, so a real
 * logged-in user is never silently shown (or worse, silently writes to)
 * the demo account.
 */
export async function resolveSession(): Promise<SessionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) return { user, isPreview: false, supabase };
  return { user: null, isPreview: isDevPreviewEnabled, supabase };
}
