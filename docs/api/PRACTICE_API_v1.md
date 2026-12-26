# Practice API – v1 (UC-10 Practice targeted questions)

Owner: Nguyễn Đặng Hoàng Khang · Jira: SCRUM-178 (backend), SCRUM-203 / SCRUM-204 (Report page section) · Status: **ready for review**

Consumers: Report page (`components/practice/PracticeQuestions.tsx`, inside Tài's `ReportView`), History (W9, UC-11: practice sessions are marked), Hưng (planning agent, UC-13, can read the weak criteria).

Code: `src/app/api/practice/generate/route.ts`, `src/app/api/practice/start/route.ts`, `src/lib/practice/practice-builder.mjs` (weak criteria, prompt input, output validation), `src/lib/practice/practice-provider.mjs` (Gemini), `src/lib/practice/practice-service.mjs` (Supabase + flow), prompt in `src/config/prompts/practice.json`.

Database: **new migration** `src/supabase/migrations/20261124000000_practice_questions.sql` (apply after `20261122000000_answer_feedback.sql`). Until it is applied both routes answer `503 DATABASE_NOT_READY` and the page shows "not set up in the database yet".

Sign-in as in the [Session API](INTERVIEW_SESSION_API_v1.md): the session cookie, or `Authorization: Bearer <access_token>`. Only the owner of the session can read or start anything (RLS).

## 1. POST /api/practice/generate – get or create the practice set

```http
POST /api/practice/generate
Content-Type: application/json

{ "sessionId": "00000000-0000-4000-8000-000000000001" }
```

What the server does (UC-10 basic flow):

1. Loads the session; it must be `completed`.
2. If questions were already generated for this session, returns them (`alreadySaved: true`, status 200) **without an AI call** (UC-10 AF1).
3. Otherwise computes the criterion averages with the same code as the report (`buildReport`), picks the **two lowest** criteria (STAR is `null` outside behavioral interviews and is skipped; ties keep the order content → structure → clarity → confidence).
4. Counts 1 call of the daily AI limit, asks Gemini for 3–5 questions per criterion in the session language, validates them (length, no duplicates of each other or of questions already asked, guardrails).
5. Saves them in `practice_questions` (one statement, so either the whole set or nothing is saved) and returns them (status 201).

The prompt receives only the settings, the two criteria with their scores, the questions already asked and the per-answer "areas to improve". No CV, JD or answers.

`GET /api/practice/generate?sessionId=…` returns the saved set, or `{ "sessionId", "state": "not_generated", "groups": [] }`. It never calls the AI.

## 2. Response (200 / 201)

```json
{
  "sessionId": "00000000-0000-4000-8000-000000000001",
  "state": "ready",
  "language": "vi",
  "generatedAt": "2026-11-24T08:00:00.000Z",
  "noMajorWeakness": false,
  "alreadySaved": false,
  "groups": [
    {
      "criterion": "clarity",
      "score": 5.2,
      "questions": [
        { "id": "…", "position": 1, "question": "Giải thích ngắn gọn cho người không chuyên: React re-render khi nào?",
          "tip": "Trả lời ý chính trong câu đầu, sau đó mới thêm ví dụ.", "practiceSessionId": null }
      ]
    },
    { "criterion": "confidence", "score": 6, "questions": [ "… 3 to 5 items …" ] }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `groups` | Exactly 2, weakest first. `criterion` is one of `content`, `structure`, `clarity`, `confidence` (same names as UC-08 and `reports.criteria_scores`). |
| `score` | Average of that criterion in the report when the set was generated (0–10). |
| `noMajorWeakness` | `true` when both scores are 7.5 or more → the page shows "no major weakness, these questions help you improve further" (UC-10 AF3). |
| `questions[].practiceSessionId` | Latest practice session started from the question, or `null`. The page shows "Continue practice" when set. |

## 3. POST /api/practice/start – start a practice session

```json
{ "practiceQuestionId": "…", "mode": "single" }
→ 201 { "sessionId": "…", "resumed": false }
→ 200 { "sessionId": "…", "resumed": true }   (that practice is still open: open it again)
```

| `mode` | Button | Session |
| --- | --- | --- |
| `"single"` (default) | "Luyện câu này" / "Practice this question" | Only that question (test case UC10-02). |
| `"all"` | "Bắt đầu phiên luyện tập" / "Start practice session" (sends the first question) | Every saved question of the report, in list order (UC10-03). |

The database function `start_practice_session(id, mode)` (migration `20261127000000_practice_session_mode.sql`) creates a new `interview_sessions` row with the same type, difficulty, language, target position, JD, CV and answer mode as the reported interview, plus `practice_mode`, `practice_question_ids` (the order) and `practice_source_session_id`. The first question is saved as question 1 (`kind = 'main'`, topic "Luyện tập: …" / "Practice: …"). The page then opens `/interview/{sessionId}`.

A practice session (SCRUM-205):

* gets its next question from `practice_next_turn()`, which `/api/interview/next` calls before the AI engine: the next saved question, or `action: "end"` after the last one. No follow-up and no AI question.
* has **no time limit** (`duration_minutes` keeps 15 only for the column check; the chat page hides the timer).
* has **no report**: the end screen shows "Back to report" (`/reports/{practice_source_session_id}`) instead of "View report", so it never enters the score trend.
* `GET /api/interview/{id}` returns `practice: { mode, total, sourceSessionId }` (null for a normal interview).

No AI call happens in this route. Each answer is still scored by `/api/evaluate-answer` (UC-08).

## 3b. POST /api/practice/similar – "Practice Similar Question" (UC-08 AF3 / UC-10 AF7)

Button on the Answer Feedback screen during an interview (SCRUM-261, test case UC08-05, BUG-08 of Build 2).

```http
POST /api/practice/similar
Content-Type: application/json

{ "answerId": "uuid of the scored answer" }
```

1. Reads the answer, its question and its feedback scores (RLS: only own answers).
2. If a similar question was already saved for this answer, it is reused (no AI call).
3. Otherwise picks the weakest scored criterion of this answer (STAR skipped when not scored; ties: content → structure → clarity → confidence), uses **1 AI call** for ONE similar question + tip in the interview language, and saves it in `practice_questions` with `source_answer_id`.
4. Opens it like "Practice this question": a `single` practice session (no follow-up, no time limit, no report).

Response `201` (new) / `200` (an open practice for this answer is reopened):

```json
{ "sessionId": "uuid of the practice session", "practiceQuestionId": "uuid", "resumed": false }
```

The page opens `/interview/{sessionId}`. `GET /api/interview/{id}` returns `practice.returnTo = "feedback"` for such a session, so the chat page shows "Back to feedback and continue the interview" (link to `/interview/{original id}`), which shows the same feedback again (UC-06 AF8). The original interview, answer and feedback are never changed. The similar question is **not** part of the report set (`GET/POST /api/practice/generate` and `mode: "all"` ignore it).

Errors: same codes as section 4. `NOT_FOUND` = not your answer; `NOT_ENOUGH_SCORES` = the answer has no score yet. `AI_DAILY_LIMIT` → the page disables the button (no immediate retry).

Database: migration `20261202000000_practice_similar.sql` (column `source_answer_id`, partial unique indexes, `start_practice_session(id, 'all')` only goes through the report set). Prompt: `src/config/prompts/practice-similar.json`.

## 4. Errors

Body: `{ "error": { "code", "message", "resetAt"? } }`.

| Status | `error.code` | When | Page |
| --- | --- | --- | --- |
| 400 | `BAD_INPUT` | Body is not `{ sessionId }` / `{ practiceQuestionId }` | – |
| 401 | `UNAUTHORIZED` | Not signed in | Sign in again |
| 404 | `NOT_FOUND` | No such session/question, **or it belongs to another user**, or not a UUID | Message |
| 409 | `SESSION_NOT_COMPLETED` | Interview not ended | Message, no retry |
| 409 | `NOT_ENOUGH_SCORES` | No scored answer, or fewer than 2 criteria with a score | Message, no retry |
| 429 | `AI_DAILY_LIMIT` | Daily AI limit used up (`resetAt` when known) | Message without "Try again" (UC-10 AF4) |
| 503 | `AI_RATE_LIMITED`, `AI_UNAVAILABLE`, `AI_TIMEOUT` | Temporary AI problem | "Try again" |
| 502 | `AI_CONTENT_BLOCKED`, `INVALID_OUTPUT` | AI output blocked or unusable | "Try again" |
| 500 | `AI_NOT_CONFIGURED`, `AI_CONFIGURATION_ERROR` | `GEMINI_API_KEY` / model missing or wrong on the server | Tell the team |
| 503 | `DATABASE_NOT_READY` | Migration not applied | Tell the team |
| 500 | `SERVER_ERROR` | Database error | "Try again" |

On every error nothing is saved and the rest of the report stays usable (UC-10 post-condition Failure).

## 5. Testing

```bash
npm test                         # tests/practice.test.mjs, practice-session.test.mjs, practice-similar.test.mjs (SQL on PGlite)
NEXT_PUBLIC_PRACTICE_MODE=mock   # in .env.local: sample questions on /reports/{id}, no Gemini, no database
# sample states: /reports/{id}?practice=strong | error | limit | few
```

Environment: optional `GEMINI_PRACTICE_MODEL` (empty = `GEMINI_MODEL`). No new secret.

## Change log

| Version | Date | Change |
| --- | --- | --- |
| v1 | 24/11/2026 | First version (SCRUM-178, SCRUM-203, SCRUM-204) |
| v1.1 | 27/11/2026 | `mode` single/all; practice sessions follow the saved questions, no time limit, no report (SCRUM-205, UC10-02/03) |
| v1.2 | 02/12/2026 | `POST /api/practice/similar` for "Practice Similar Question" (SCRUM-261, BUG-08); `practice.returnTo` on the session |
