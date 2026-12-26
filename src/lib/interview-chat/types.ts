// Types for the chat interview page /interview/[id] (SCRUM-95). Owner: Khang.
// Contracts:
// - GET /api/interview/{id}: docs/api/INTERVIEW_SESSION_API_v1.md (Nhân)
// - POST /api/interview/next: docs/api/INTERVIEW_NEXT_API_v1.md (Hưng, SCRUM-92/93)
// If a provider changes the JSON shape, update this file first.

export type InterviewLanguage = "vi" | "en";
export type InterviewType = "hr" | "technical" | "behavioral";
export type InterviewDifficulty = "easy" | "medium" | "hard";
export type SessionStatus = "in_progress" | "completed" | "abandoned";

export type ChatSettings = {
  type: InterviewType;
  difficulty: InterviewDifficulty;
  language: InterviewLanguage;
  targetPosition: string;
  durationMinutes: number;
  plannedQuestions: number;
  inputMode: "text" | "voice";
};

export type ChatQuestion = {
  id: string;
  content: string;
  topic: string;
  kind: "main" | "follow_up";
  position: number;
};

export type ChatAnswer = { id: string; content: string; inputMode?: "text" | "voice"; durationSeconds?: number | null; createdAt?: string };

// UC-07: how the answer was given. durationSeconds is the speaking time of a voice answer
// (used for the speaking pace in the report, UC-09); null for typed answers.
export type AnswerMeta = { inputMode: "text" | "voice"; durationSeconds: number | null };

/** Why voice input stopped without a usable result (UC-07 alternative flows 2–4). */
export type VoiceError = "denied" | "no-mic" | "no-speech" | "network" | "unavailable";

// One question and (once the user replied) its saved answer.
export type ChatTurn = { question: ChatQuestion; answer: ChatAnswer | null };

export type ChatSession = {
  id: string;
  status: SessionStatus;
  startedAt: string | null;
  settings: ChatSettings;
  // Skill names from the linked /api/analyze-fit result; null when no analysis is linked.
  skills: { matched: string[]; missing: string[] } | null;
  turns: ChatTurn[];
  // UC-10 (SCRUM-205): set when the session practises saved questions from a report.
  // No timer, no follow-up, no report; the end screen links back to the source report.
  practice?: ChatPractice | null;
};

export type ChatPractice = {
  mode: "single" | "all";
  total: number;
  sourceSessionId: string | null;
  // "feedback": started with "Practice Similar Question" (UC-08 AF3, SCRUM-261); the way back
  // is the original interview, which shows the same feedback again. Missing = "report".
  returnTo?: "report" | "feedback";
};

/** Where a practice session goes back to: the source report or the original feedback. */
export function practiceBackHref(practice: ChatPractice | null | undefined): string | null {
  if (!practice?.sourceSessionId) return null;
  return practice.returnTo === "feedback" ? `/interview/${practice.sourceSessionId}` : `/reports/${practice.sourceSessionId}`;
}

export type NextAction = "follow_up" | "next_topic" | "end";
export type NextResult = { action: NextAction; question: ChatQuestion | null };

export type ChatErrorCode =
  | "BAD_INPUT"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "STALE_TURN"
  | "GENERATION_IN_PROGRESS"
  | "LEASE_LOST"
  | "SESSION_CONTEXT_INVALID"
  | "AI_CONTENT_BLOCKED"
  | "AI_RATE_LIMITED"
  | "INVALID_OUTPUT"
  | "AI_UNAVAILABLE"
  | "DATABASE_NOT_READY"
  | "AI_NOT_CONFIGURED"
  | "AI_TIMEOUT"
  | "AI_DAILY_LIMIT"
  | "SESSION_CLOSED"
  | "ANSWER_CONFLICT" // the question already has a different saved answer (lost response, edited text)
  | "RESPONSE_TIMEOUT"
  | "REQUEST_CANCELLED"
  | "SAVE_FAILED" // client side: the answer could not be saved
  | "NETWORK_ERROR" // client side: the request never reached the server
  | "SERVER_ERROR";

export class InterviewChatError extends Error {
  constructor(
    public code: ChatErrorCode,
    message: string = code,
  ) {
    super(message);
  }
}

// SCRUM-128: why the interview ended. "reopened" = a finished session opened again later.
export type EndReason = "completed" | "time_up" | "user" | "reopened";

// Same limit as the interview engine (each answer at most 12k characters).
export const ANSWER_MAX_CHARS = 12000;
