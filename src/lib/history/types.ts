// History page (Screen: History, UC-11). Owner: Khang. Jira: SCRUM-206 (W8 skeleton with sample data).
// Draft shape for the History API (Hưng, W9, sample due Tue 1/12). The page only reads these fields,
// so when the real API arrives only client.ts changes. See docs/api/HISTORY_CONTRACT_DRAFT.md.

export type HistoryType = "hr" | "technical" | "behavioral";
export type HistoryStatus = "in_progress" | "completed" | "abandoned";

export interface HistorySession {
  id: string;
  targetPosition: string | null;
  type: HistoryType;
  difficulty: "easy" | "medium" | "hard";
  language: "vi" | "en";
  status: HistoryStatus;
  /** True when the session was started from a targeted practice question (UC-10). */
  isPractice: boolean;
  startedAt: string;
  endedAt: string | null;
  /** Real length of the session in seconds; null while unfinished. */
  durationSeconds: number | null;
  /** Overall report score 0–10; null when unfinished or not scored. */
  overallScore: number | null;
}

export interface HistoryResponse {
  sessions: HistorySession[];
}

export type HistoryTypeFilter = "all" | HistoryType;
export type HistoryDateFilter = "all" | "7d" | "30d";

// ---- Bookmarks (UC-12, SCRUM-239). Draft shape for Hưng's bookmark endpoints (SCRUM-241). ----

export interface HistoryBookmark {
  questionId: string;
  sessionId: string;
  question: string;
  type: HistoryType;
  targetPosition: string | null;
  /** Start of the session that contains the question. */
  sessionStartedAt: string;
  /** When the question was bookmarked. */
  createdAt: string;
  /** False for a practice or unfinished session: there is no report to open (link to the session instead). */
  hasReport: boolean;
}

export interface BookmarksResponse {
  bookmarks: HistoryBookmark[];
}

/** Where the data on the page came from: the real API, or sample data because the API is not deployed yet. */
export type HistorySource = "api" | "sample";

export type HistoryErrorCode = "UNAUTHORIZED" | "NETWORK_ERROR" | "SERVER_ERROR" | "INVALID_RESPONSE";

export class HistoryLoadError extends Error {
  constructor(public code: HistoryErrorCode) {
    super(code);
    this.name = "HistoryLoadError";
  }
}
