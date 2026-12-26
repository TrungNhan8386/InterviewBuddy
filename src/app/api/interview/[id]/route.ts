import type { NextRequest } from "next/server";
import { apiError, apiJson, getSignedInClient, isSupabaseConfigured } from "@/lib/interview/http";
import {
  isUuid,
  toProgress,
  toResumeState,
  toSessionResponse,
  toTurns,
  type SessionStatus,
} from "@/lib/interview/session-contract.mjs";

// GET /api/interview/{id} – settings of one session, its linked fit analysis,
// every question with its answer, and what the chat page should do next
// (resume, SCRUM-80). Another user's session returns 404 (not 403), so ids
// cannot be probed.
export async function GET(request: NextRequest, ctx: RouteContext<"/api/interview/[id]">) {
  if (!isSupabaseConfigured) return apiError("SERVER_ERROR");

  const auth = await getSignedInClient(request);
  if (!auth) return apiError("UNAUTHORIZED");

  const { id } = await ctx.params;
  if (!isUuid(id)) return apiError("NOT_FOUND");

  const [session, questions, practice] = await Promise.all([
    auth.supabase
      .from("interview_sessions")
      .select(
        "id, status, created_at, started_at, ended_at, round_type, difficulty, language, target_position, " +
          "interview_date, duration_minutes, input_mode, planned_questions, " +
          "fit_analyses (id, fit_score, language, created_at, result)",
      )
      .eq("id", id)
      .maybeSingle(),
    auth.supabase
      .from("questions")
      .select("id, position, kind, topic, content, created_at, answers (id, content, input_mode, duration_seconds, created_at)")
      .eq("session_id", id)
      .order("position"),
    // UC-10 (SCRUM-205, Khang): practice sessions have no timer and link back to the report.
    // A separate query, so the chat keeps working before migration 20261127000000 is applied.
    auth.supabase
      .from("interview_sessions")
      .select("practice_mode, practice_question_ids, practice_source_session_id")
      .eq("id", id)
      .maybeSingle(),
  ]);

  if (session.error || questions.error) {
    console.error("[api/interview/:id] select failed:", (session.error ?? questions.error)?.message);
    return apiError("SERVER_ERROR");
  }
  if (!session.data) return apiError("NOT_FOUND");

  const row = session.data as unknown as Record<string, unknown>;
  // Questions start only on the first /next call; before that the timer has not started.
  const turns = toTurns((questions.data ?? []) as unknown as Record<string, unknown>[]);
  const practiceRow = practice.error ? null : (practice.data as Record<string, unknown> | null);
  // UC-08 AF3 (SCRUM-261, Khang): a "Practice Similar Question" session goes back to the feedback.
  // Before migration 20261202000000 the column is missing: the query fails and "report" is kept.
  let returnTo: "report" | "feedback" = "report";
  const firstPracticeId = Array.isArray(practiceRow?.practice_question_ids) ? practiceRow.practice_question_ids[0] : null;
  if (practiceRow?.practice_mode === "single" && typeof firstPracticeId === "string") {
    const source = await auth.supabase.from("practice_questions").select("source_answer_id").eq("id", firstPracticeId).maybeSingle();
    if (!source.error && typeof (source.data as { source_answer_id?: unknown } | null)?.source_answer_id === "string") returnTo = "feedback";
  }
  const base = toSessionResponse(row);
  return apiJson({
    ...base,
    startedAt: turns.length ? base.startedAt : null,
    turns,
    progress: toProgress(turns, base.settings.plannedQuestions),
    resume: toResumeState(row.status as SessionStatus, turns),
    practice: toPractice(practiceRow, returnTo),
  });
}

// null for a normal interview; otherwise { mode, total, sourceSessionId, returnTo }.
function toPractice(row: Record<string, unknown> | null, returnTo: "report" | "feedback") {
  if (!row || (row.practice_mode !== "single" && row.practice_mode !== "all")) return null;
  const ids = Array.isArray(row.practice_question_ids) ? row.practice_question_ids : [];
  return {
    mode: row.practice_mode,
    total: ids.length,
    sourceSessionId: typeof row.practice_source_session_id === "string" ? row.practice_source_session_id : null,
    returnTo,
  };
}
