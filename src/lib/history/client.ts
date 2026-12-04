import { mockBookmarks, mockHistory, type HistoryDemo } from "./mock";
import {
  HistoryLoadError,
  type BookmarksResponse,
  type HistoryBookmark,
  type HistoryResponse,
  type HistorySession,
  type HistorySource,
} from "./types";

// History page (UC-11) and bookmarks (UC-12). Owner: Khang. Jira: SCRUM-238, SCRUM-239.
// Draft contract for Hưng's History API (SCRUM-241): docs/api/HISTORY_CONTRACT_DRAFT.md
//   GET    /api/history                       sessions of the signed-in user, newest first
//   GET    /api/bookmarks                     bookmarked questions, newest first
//   PUT    /api/bookmarks/{questionId}        add (safe to repeat)
//   DELETE /api/bookmarks/{questionId}        remove (safe to repeat)
// Until the API is deployed, the route answers with Next.js' HTML 404: the page then shows the
// sample data with a notice, so staging never breaks. Once Hưng's routes are merged, the real data
// is used without another change. NEXT_PUBLIC_HISTORY_MODE=mock (or NEXT_PUBLIC_INTERVIEW_MOCK=1)
// always uses the sample data.
export const HISTORY_MOCK =
  process.env.NEXT_PUBLIC_HISTORY_MODE === "mock" || process.env.NEXT_PUBLIC_INTERVIEW_MOCK === "1";

const TYPES = ["hr", "technical", "behavioral"];
const isText = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const isDate = (v: unknown): v is string => isText(v) && Number.isFinite(Date.parse(v));
const score = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 10 ? v : null);

/** Thrown inside the client when the API route does not exist yet (HTML 404). */
class NotDeployed extends Error {}

async function request(url: string, init: RequestInit & { signal?: AbortSignal } = {}): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { cache: "no-store", ...init });
  } catch {
    if (init.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    throw new HistoryLoadError("NETWORK_ERROR");
  }
  const json = (response.headers.get("content-type") ?? "").includes("application/json");
  if ((response.status === 404 || response.status === 405) && !json) throw new NotDeployed();
  const body: unknown = json ? await response.json().catch(() => null) : null;
  if (response.status === 401) throw new HistoryLoadError("UNAUTHORIZED");
  if (!response.ok || (body as { error?: unknown } | null)?.error) throw new HistoryLoadError("SERVER_ERROR");
  return body;
}

export function parseHistory(body: unknown): HistorySession[] {
  const list = (body as { sessions?: unknown } | null)?.sessions;
  if (!Array.isArray(list)) throw new HistoryLoadError("INVALID_RESPONSE");
  return list
    .map((raw) => raw as Record<string, unknown>)
    .filter((s) => isText(s?.id) && TYPES.includes(s.type as string) && isDate(s.startedAt))
    .map((s) => ({
      id: String(s.id),
      targetPosition: isText(s.targetPosition) ? s.targetPosition : null,
      type: s.type as HistorySession["type"],
      difficulty: s.difficulty === "easy" || s.difficulty === "hard" ? s.difficulty : "medium",
      language: s.language === "en" ? "en" : "vi",
      status: s.status === "in_progress" || s.status === "abandoned" ? s.status : "completed",
      isPractice: s.isPractice === true,
      startedAt: String(s.startedAt),
      endedAt: isDate(s.endedAt) ? s.endedAt : null,
      durationSeconds: typeof s.durationSeconds === "number" && s.durationSeconds >= 0 ? s.durationSeconds : null,
      overallScore: score(s.overallScore),
    }));
}

export function parseBookmarks(body: unknown): HistoryBookmark[] {
  const list = (body as { bookmarks?: unknown } | null)?.bookmarks;
  if (!Array.isArray(list)) throw new HistoryLoadError("INVALID_RESPONSE");
  return list
    .map((raw) => raw as Record<string, unknown>)
    .filter((b) => isText(b?.questionId) && isText(b.sessionId) && isText(b.question) && TYPES.includes(b.type as string))
    .map((b) => ({
      questionId: String(b.questionId),
      sessionId: String(b.sessionId),
      question: String(b.question).trim(),
      type: b.type as HistoryBookmark["type"],
      targetPosition: isText(b.targetPosition) ? b.targetPosition : null,
      sessionStartedAt: isDate(b.sessionStartedAt) ? b.sessionStartedAt : String(b.createdAt ?? ""),
      createdAt: isDate(b.createdAt) ? b.createdAt : "",
      hasReport: b.hasReport !== false,
    }));
}

export async function loadHistory(
  options: { signal?: AbortSignal; demo?: HistoryDemo } = {},
): Promise<{ sessions: HistorySession[]; source: HistorySource }> {
  const sample = (): HistoryResponse => {
    if (options.demo === "error") throw new HistoryLoadError("SERVER_ERROR");
    return mockHistory(options.demo);
  };
  if (HISTORY_MOCK || (options.demo && options.demo !== "default")) return { sessions: sample().sessions, source: "sample" };
  try {
    return { sessions: parseHistory(await request("/api/history", { signal: options.signal })), source: "api" };
  } catch (error) {
    if (error instanceof NotDeployed) return { sessions: sample().sessions, source: "sample" };
    throw error;
  }
}

export async function loadBookmarks(
  options: { signal?: AbortSignal; demo?: HistoryDemo } = {},
): Promise<{ bookmarks: HistoryBookmark[]; source: HistorySource }> {
  const sample = (): BookmarksResponse => mockBookmarks(options.demo);
  if (HISTORY_MOCK || (options.demo && options.demo !== "default")) return { bookmarks: sample().bookmarks, source: "sample" };
  try {
    return { bookmarks: parseBookmarks(await request("/api/bookmarks", { signal: options.signal })), source: "api" };
  } catch (error) {
    if (error instanceof NotDeployed) return { bookmarks: sample().bookmarks, source: "sample" };
    throw error;
  }
}

/**
 * Adds or removes one bookmark (UC-12 basic flow / AF1). Safe to repeat.
 * Returns "sample" when the API is not deployed yet: the change is only kept on this page.
 */
export async function saveBookmark(questionId: string, bookmarked: boolean): Promise<HistorySource> {
  if (HISTORY_MOCK) {
    await new Promise((r) => setTimeout(r, 300));
    return "sample";
  }
  try {
    await request(`/api/bookmarks/${encodeURIComponent(questionId)}`, { method: bookmarked ? "PUT" : "DELETE" });
    return "api";
  } catch (error) {
    if (error instanceof NotDeployed) return "sample";
    throw error;
  }
}
