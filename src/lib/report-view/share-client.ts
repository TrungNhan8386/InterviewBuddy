// Owner side of the share link (UC-15, Nhân, SCRUM-251/252, docs/api/SHARE_API_v1.md):
// GET / POST / DELETE /api/report/{sessionId}/share. Same-origin request: the sign-in cookie
// is sent by the browser.

export type ShareLink =
  | { shared: true; token: string; url: string; sharedAt: string }
  | { shared: false; token: null; url: null; sharedAt: null };

export type ShareErrorCode =
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "SESSION_NOT_COMPLETED"
  | "REPORT_NOT_READY"
  | "NO_SCORED_ANSWERS"
  | "SERVER_ERROR"
  | "NETWORK"
  | "INVALID_RESPONSE";

export class ShareRequestError extends Error {
  code: ShareErrorCode;
  constructor(code: ShareErrorCode) {
    super(code);
    this.name = "ShareRequestError";
    this.code = code;
  }
}

const KNOWN: ReadonlySet<string> = new Set([
  "UNAUTHORIZED",
  "NOT_FOUND",
  "SESSION_NOT_COMPLETED",
  "REPORT_NOT_READY",
  "NO_SCORED_ANSWERS",
  "SERVER_ERROR",
]);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export function parseShareLink(body: unknown): ShareLink {
  if (!isRecord(body) || typeof body.shared !== "boolean") throw new ShareRequestError("INVALID_RESPONSE");
  if (!body.shared) return { shared: false, token: null, url: null, sharedAt: null };
  const { token, url, sharedAt } = body;
  if (typeof token !== "string" || typeof url !== "string" || !url.startsWith("/share/") || typeof sharedAt !== "string") {
    throw new ShareRequestError("INVALID_RESPONSE");
  }
  return { shared: true, token, url, sharedAt };
}

async function call(sessionId: string, method: "GET" | "POST" | "DELETE", signal?: AbortSignal): Promise<ShareLink> {
  let response: Response;
  try {
    response = await fetch(`/api/report/${encodeURIComponent(sessionId)}/share`, { method, cache: "no-store", signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ShareRequestError("NETWORK");
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // handled below
  }
  if (!response.ok) {
    const code = isRecord(body) && isRecord(body.error) ? body.error.code : null;
    throw new ShareRequestError(typeof code === "string" && KNOWN.has(code) ? (code as ShareErrorCode) : "SERVER_ERROR");
  }
  return parseShareLink(body);
}

export const getShareLink = (sessionId: string, signal?: AbortSignal) => call(sessionId, "GET", signal);
export const createShareLink = (sessionId: string) => call(sessionId, "POST");
export const revokeShareLink = (sessionId: string) => call(sessionId, "DELETE");
