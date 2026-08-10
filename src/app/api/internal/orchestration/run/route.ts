import { NextResponse } from "next/server";
import {
  extractOrchestrationSecret,
  isAuthorizedOrchestrationTrigger,
  runOrchestrationTrigger,
} from "@/features/background-orchestration/trigger";

/**
 * Runtime Trigger + Bootstrap Hooks phase — the secure internal HTTP
 * boundary future runtime adapters (Vercel Cron, an external scheduler, a
 * queue worker) call to make the background orchestration pipeline
 * actually execute. Contains ZERO intelligence/business logic itself —
 * everything (authorization, invocation, summarization) lives in
 * `background-orchestration/trigger.ts`, which is the directly-testable
 * unit; this file is only the Request → Response adapter.
 *
 * Accepts no request body and no query parameters: there is no
 * user-controlled `userId` or job payload anywhere on this path — a
 * request either authenticates and gets "whatever is currently due,
 * bounded" processed, or it doesn't authenticate at all. Safe to invoke
 * concurrently/repeatedly (idempotent by construction — see
 * `runDueOrchestration`'s atomic claim/lease semantics); a second
 * concurrent call simply finds less (or no) due work still claimable.
 */
export async function POST(request: Request) {
  const provided = extractOrchestrationSecret(request);
  if (!isAuthorizedOrchestrationTrigger(provided)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await runOrchestrationTrigger();
    return NextResponse.json(summary);
  } catch (error) {
    // Never a raw stack trace / internal payload in the response — server
    // logs get the detail, the caller gets an honest but compact failure.
    console.error("[api/internal/orchestration/run] trigger failed", error);
    return NextResponse.json({ error: "Orchestration trigger failed" }, { status: 500 });
  }
}
