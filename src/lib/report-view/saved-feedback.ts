import { parseFeedback } from "@/lib/answer-feedback/client";
import type { AnswerFeedback } from "@/lib/answer-feedback/types";

// Reads the SAVED feedback of one answer for the Report page (UC-09 step 7, SCRUM-226).
// GET /api/evaluate-answer?answerId=… only (docs/api/ANSWER_FEEDBACK_API_v1.md, step 7):
// it never calls Gemini, never creates feedback and never uses AI allowance.

export type SavedFeedbackResult =
  | { status: "ready"; feedback: AnswerFeedback }
  | { status: "none" } // saved answer without feedback (not_evaluated or failed)
  | { status: "generating" };

export type SavedFeedbackErrorCode = "UNAUTHORIZED" | "NOT_FOUND" | "NETWORK" | "SERVER_ERROR";

export class SavedFeedbackError extends Error {
  code: SavedFeedbackErrorCode;
  constructor(code: SavedFeedbackErrorCode) {
    super(code);
    this.name = "SavedFeedbackError";
    this.code = code;
  }
}

export async function loadSavedFeedback(answerId: string, signal?: AbortSignal): Promise<SavedFeedbackResult> {
  let response: Response;
  try {
    response = await fetch(`/api/evaluate-answer?answerId=${encodeURIComponent(answerId)}`, { cache: "no-store", signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new SavedFeedbackError("NETWORK");
  }
  const body = (await response.json().catch(() => null)) as { feedback?: unknown; state?: string } | null;
  if (response.status === 401) throw new SavedFeedbackError("UNAUTHORIZED");
  if (response.status === 404) throw new SavedFeedbackError("NOT_FOUND");
  if (!response.ok || !body) throw new SavedFeedbackError("SERVER_ERROR");
  if (body.feedback) {
    try {
      return { status: "ready", feedback: parseFeedback(body, answerId) as AnswerFeedback };
    } catch {
      throw new SavedFeedbackError("SERVER_ERROR");
    }
  }
  if (body.state === "generating") return { status: "generating" };
  return { status: "none" };
}
