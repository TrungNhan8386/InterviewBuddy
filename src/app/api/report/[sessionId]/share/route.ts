import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { createAiCallCounter } from "@/lib/ai/daily-limit.mjs";
import { getSignedInClient, isSupabaseConfigured } from "@/lib/interview/http";
import { isUuid } from "@/lib/interview/session-contract.mjs";
import { ShareError, createShareRepository, createShareService } from "@/lib/report/report-share.mjs";
import { ReportError, createReportRepository, createReportService } from "@/lib/report/report-service.mjs";
import { createReportSummaryProvider } from "@/lib/report/report-summary.mjs";

export const runtime = "nodejs";
export const maxDuration = 30;

const MESSAGES: Record<string, string> = {
  UNAUTHORIZED: "Please sign in first.",
  NOT_FOUND: "Report not found.",
  SESSION_NOT_COMPLETED: "The interview has not ended yet.",
  REPORT_NOT_READY: "Open the report first; it can be shared once it is ready.",
  NO_SCORED_ANSWERS: "No answer of this interview has been scored yet.",
  SERVER_ERROR: "Could not change the share link. The report stays as it was. Please try again.",
};

const headers = { "Cache-Control": "no-store" };

function error(code: string, status: number) {
  return NextResponse.json({ error: { code, message: MESSAGES[code] } }, { status, headers });
}

type Action = "status" | "create" | "revoke";

// GET    /api/report/{sessionId}/share  current link of the report, if any (UC-15 AF1)
// POST   /api/report/{sessionId}/share  create the link, or return the active one (UC-15 steps 4–6)
// DELETE /api/report/{sessionId}/share  stop sharing; sharing again makes a new link (UC-15 AF2)
// Owner only (RLS). Contract: docs/api/SHARE_API_v1.md (SCRUM-251, SCRUM-252)
async function handle(request: NextRequest, ctx: RouteContext<"/api/report/[sessionId]/share">, action: Action) {
  if (!isSupabaseConfigured) return error("SERVER_ERROR", 500);
  const auth = await getSignedInClient(request);
  if (!auth) return error("UNAUTHORIZED", 401);

  const { sessionId } = await ctx.params;
  // Another user's session returns 404 as well, so ids cannot be probed.
  if (!isUuid(sessionId)) return error("NOT_FOUND", 404);

  const share = createShareService({
    repository: createShareRepository(auth.supabase),
    // Only used when a link is created. The report row exists by then, so the saved
    // AI summary is reused and no AI call is made.
    getReport: createReportService({
      repository: createReportRepository(auth.supabase),
      provider: createReportSummaryProvider(),
      consume: createAiCallCounter(auth.supabase),
    }),
  });
  try {
    if (action === "create") {
      const { created, link } = await share.create(sessionId, { signal: request.signal });
      return NextResponse.json(link, { status: created ? 201 : 200, headers });
    }
    const link = action === "revoke" ? await share.revoke(sessionId) : await share.status(sessionId);
    return NextResponse.json(link, { headers });
  } catch (e) {
    if (e instanceof ShareError || e instanceof ReportError) return error(e.code, e.status);
    console.error(`[api/report/:sessionId/share ${action}] failed:`, e instanceof Error ? e.message : "unknown error");
    return error("SERVER_ERROR", 500);
  }
}

export function GET(request: NextRequest, ctx: RouteContext<"/api/report/[sessionId]/share">) {
  return handle(request, ctx, "status");
}

export function POST(request: NextRequest, ctx: RouteContext<"/api/report/[sessionId]/share">) {
  return handle(request, ctx, "create");
}

export function DELETE(request: NextRequest, ctx: RouteContext<"/api/report/[sessionId]/share">) {
  return handle(request, ctx, "revoke");
}
