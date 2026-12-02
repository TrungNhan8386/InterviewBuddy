import { mockReport } from "@/lib/report-view/mock";
import { parseReport } from "@/lib/report-view/client";
import type { ReportResponse } from "@/lib/report-view/types";

// Read-only shared report for a mentor without an account (UC-16). Owner: Khang. Jira: SCRUM-240.
// Draft contract for Nhân's share API (SCRUM-251): docs/api/SHARED_REPORT_CONTRACT_DRAFT.md
//   GET /api/share/{token}  (no sign-in)  → 200 { report, sharedAt }
//                                         → 404 { error: { code: "LINK_NOT_AVAILABLE" } } revoked / unknown token
// The page never sends the token anywhere else (no-referrer) and has no control that changes data.

export type SharedReportErrorCode = "LINK_NOT_AVAILABLE" | "SERVICE_UNAVAILABLE";

export class SharedReportError extends Error {
  constructor(public code: SharedReportErrorCode) {
    super(code);
    this.name = "SharedReportError";
  }
}

export type SharedReportDemo = "ready" | "unavailable" | "error" | "loading";
export const SHARED_REPORT_DEMOS: SharedReportDemo[] = ["ready", "unavailable", "error", "loading"];

// Only hard-to-guess tokens are sent to the server (letters, digits, - and _, 16–128 characters).
const TOKEN = /^[A-Za-z0-9_-]{16,128}$/u;

export function isShareToken(token: string) {
  return TOKEN.test(token);
}

/** Removes ids that a mentor does not need (answers and questions are opened only by the owner). */
function forMentor(report: ReportResponse): ReportResponse {
  return {
    ...report,
    timeline: report.timeline.map((item) => ({ ...item, answerId: null, questionId: null })),
  };
}

export async function loadSharedReport(
  token: string,
  options: { signal?: AbortSignal; demo?: SharedReportDemo } = {},
): Promise<{ report: ReportResponse; sharedAt: string | null; sample: boolean }> {
  if (options.demo) {
    await new Promise((r) => setTimeout(r, 400));
    if (options.demo === "unavailable") throw new SharedReportError("LINK_NOT_AVAILABLE");
    if (options.demo === "error") throw new SharedReportError("SERVICE_UNAVAILABLE");
    return { report: forMentor(mockReport("default")), sharedAt: new Date().toISOString(), sample: true };
  }
  // A malformed token can never be valid: same answer as a revoked link, without a request.
  if (!isShareToken(token)) throw new SharedReportError("LINK_NOT_AVAILABLE");
  let response: Response;
  try {
    response = await fetch(`/api/share/${encodeURIComponent(token)}`, {
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new SharedReportError("SERVICE_UNAVAILABLE");
  }
  const json = (response.headers.get("content-type") ?? "").includes("application/json");
  const body: unknown = json ? await response.json().catch(() => null) : null;
  const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
  // 404 with the API's code (or 410): the link was revoked or never existed (UC-16 AF1).
  if ((response.status === 404 && code === "LINK_NOT_AVAILABLE") || response.status === 410) {
    throw new SharedReportError("LINK_NOT_AVAILABLE");
  }
  // Any other failure, also "API not deployed yet" (HTML 404): AF2 with "Try again".
  if (!response.ok || !body) throw new SharedReportError("SERVICE_UNAVAILABLE");
  try {
    const b = body as { report?: unknown; sharedAt?: unknown };
    return {
      report: forMentor(parseReport(b.report)),
      sharedAt: typeof b.sharedAt === "string" ? b.sharedAt : null,
      sample: false,
    };
  } catch {
    throw new SharedReportError("SERVICE_UNAVAILABLE");
  }
}
