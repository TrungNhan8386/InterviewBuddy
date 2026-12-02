import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { createAiCallCounter } from "@/lib/ai/daily-limit.mjs";
import { getSignedInClient, isSupabaseConfigured } from "@/lib/interview/http";
import { isUuid } from "@/lib/interview/session-contract.mjs";
import { createPracticeProvider } from "@/lib/practice/practice-provider.mjs";
import {
  PRACTICE_ERROR_STATUS,
  PracticeError,
  createPracticeRepository,
  createPracticeService,
  type PracticeErrorCode,
} from "@/lib/practice/practice-service.mjs";

export const runtime = "nodejs";
export const maxDuration = 60;

// POST /api/practice/similar { "answerId": … } – "Practice Similar Question" on the
// Answer Feedback page (UC-08 AF3 / UC-10 AF7, SCRUM-261 BUG-08). Owner: Khang.
// Asks the AI for ONE similar question for the weakest criterion of this answer
// (1 AI call), saves it and opens it as a one-question practice session.
// The same answer again reuses the saved question (no AI call).
// The page then opens /interview/{sessionId}; the original interview is unchanged.
// Contract: docs/api/PRACTICE_API_v1.md

const MESSAGES: Record<PracticeErrorCode, string> = {
  BAD_INPUT: "Send a valid answerId.",
  UNAUTHORIZED: "Please sign in first.",
  NOT_FOUND: "Answer not found.",
  SESSION_NOT_COMPLETED: "The interview has not ended yet.",
  NOT_ENOUGH_SCORES: "This answer has no score yet, so a similar question cannot be chosen.",
  AI_DAILY_LIMIT: "You have used all AI calls for today. The limit resets at 00:00 Vietnam time.",
  AI_RATE_LIMITED: "The AI service is busy. Please try again in a moment.",
  AI_UNAVAILABLE: "The AI service is not available. Please try again.",
  AI_TIMEOUT: "The AI service took too long. Please try again.",
  AI_CONTENT_BLOCKED: "The AI could not write a similar question for this answer.",
  INVALID_OUTPUT: "The AI returned a question that could not be used. Please try again.",
  AI_NOT_CONFIGURED: "The AI service is not configured on the server.",
  AI_CONFIGURATION_ERROR: "The AI service is not configured correctly on the server.",
  DATABASE_NOT_READY: "The practice feature is not set up in the database yet.",
  SERVER_ERROR: "Could not open the practice question. Please try again.",
};

function error(code: PracticeErrorCode, details?: Record<string, unknown> | null) {
  return NextResponse.json(
    { error: { code, message: MESSAGES[code], ...(details ?? {}) } },
    { status: PRACTICE_ERROR_STATUS[code], headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured) return error("SERVER_ERROR");
  const auth = await getSignedInClient(request);
  if (!auth) return error("UNAUTHORIZED");
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return error("BAD_INPUT");
  }
  const answerId = (body as { answerId?: unknown } | null)?.answerId;
  if (!body || typeof body !== "object" || Array.isArray(body)
      || Object.keys(body).some((k) => k !== "answerId") || typeof answerId !== "string") {
    return error("BAD_INPUT");
  }
  // Another user's answer returns 404 as well, so ids cannot be probed.
  if (!isUuid(answerId)) return error("NOT_FOUND");
  const practice = createPracticeService({
    repository: createPracticeRepository(auth.supabase),
    provider: createPracticeProvider(),
    consume: createAiCallCounter(auth.supabase),
  });
  try {
    const result = await practice.similar(answerId, { signal: request.signal });
    return NextResponse.json(result, { status: result.resumed ? 200 : 201, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof PracticeError) return error(e.code, e.details);
    console.error("[api/practice/similar] failed:", e instanceof Error ? e.message : "unknown error");
    return error("SERVER_ERROR");
  }
}
