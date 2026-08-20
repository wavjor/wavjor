import { redirect } from "next/navigation";

/**
 * Product Shell / Legacy Cleanup Pass — "AI Analysis Engine" is retired as a
 * standalone user-facing product surface (per the rebuild spec: only
 * Today/Radar/Portfolio/Assets/History/Settings remain primary, and this
 * page specifically should not remain reachable at all). Its old content
 * (AI Health Index, tactical signals, macro sentiment — `components/
 * ai-analysis/*`) was audited and found to be legacy, mock-shaped Dashboard-
 * era modules with no already-approved new destination, so nothing here was
 * blindly copied elsewhere; genuinely personalized decision content already
 * lives in Radar, general asset sentiment in Assets. The components
 * themselves are left in place (unused, not deleted) in case a future phase
 * wants to mine them — this route just no longer renders them. The
 * underlying `features/ai-analysis/` AI-provider layer is completely
 * untouched.
 */
export default function AIAnalysisPage() {
  redirect("/today");
}
