import { ReportLoadError, type ReportLoadErrorCode } from "./client";

// Downloads GET /api/report/{sessionId}/pdf (Nhân, SCRUM-225, UC-14) for the Export PDF button.
// Same errors as the report itself. The PDF reuses the saved AI summary and never retries it.

const KNOWN: ReadonlySet<string> = new Set(["UNAUTHORIZED", "NOT_FOUND", "SESSION_NOT_COMPLETED", "NO_SCORED_ANSWERS", "SERVER_ERROR"]);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

const FALLBACK_NAME = "interview-report.pdf";

// File name from Content-Disposition (attachment; filename="..."), only plain safe characters.
export function pdfFileName(header: string | null): string {
  const match = header?.match(/filename="?([^";]+)"?/i);
  const name = match?.[1]?.trim() ?? "";
  return /^[\w.\- ()]+\.pdf$/i.test(name) ? name : FALLBACK_NAME;
}

export async function fetchReportPdf(
  sessionId: string,
  options: { signal?: AbortSignal } = {},
): Promise<{ blob: Blob; fileName: string }> {
  let response: Response;
  try {
    response = await fetch(`/api/report/${encodeURIComponent(sessionId)}/pdf`, { cache: "no-store", signal: options.signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ReportLoadError("NETWORK");
  }

  if (!response.ok) {
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      // not JSON: handled below
    }
    const code = isRecord(body) && isRecord(body.error) ? body.error.code : undefined;
    throw new ReportLoadError(typeof code === "string" && KNOWN.has(code) ? (code as ReportLoadErrorCode) : "SERVER_ERROR");
  }

  const blob = await response.blob();
  if (blob.type !== "application/pdf" || blob.size === 0) throw new ReportLoadError("INVALID_RESPONSE");
  return { blob, fileName: pdfFileName(response.headers.get("Content-Disposition")) };
}

// Starts the browser download of a file that is already in memory.
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
