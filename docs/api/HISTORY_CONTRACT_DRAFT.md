# History API – draft contract for UC-11 (for Hưng, W9)

Status: **draft from the UI side** (Khang, SCRUM-206, updated 02/12 for SCRUM-238/239). The History page skeleton (`/history`) uses this shape with sample data (`src/lib/history/mock.ts`). Hưng owns the real API (W9, sample due Tue 1/12); change anything here, and the page only needs `src/lib/history/types.ts` + the load function updated.

## Proposed request

```http
GET /api/history            → all sessions of the signed-in user, newest first
```

Filtering by type and date is done on the page for now (UC-11 step 4–5). If the list gets long, add `?type=` and `?from=` later.

## Proposed response

```json
{
  "sessions": [
    {
      "id": "…",
      "targetPosition": "Frontend Developer Intern",
      "type": "behavioral",
      "difficulty": "medium",
      "language": "vi",
      "status": "completed",
      "isPractice": false,
      "startedAt": "2026-11-22T08:00:00.000Z",
      "endedAt": "2026-11-22T08:15:29.000Z",
      "durationSeconds": 929,
      "overallScore": 6.6
    }
  ]
}
```

| Field | Source in the database | Used for |
| --- | --- | --- |
| `type`, `difficulty`, `language`, `targetPosition` | `interview_sessions` | Row text, type filter |
| `status` | `interview_sessions.status` | `in_progress` → "Unfinished" + Resume (UC-11 AF3) |
| `isPractice` | `interview_sessions.source_practice_question_id is not null` (migration 20261124) | "Practice" badge |
| `startedAt`, `endedAt`, `durationSeconds` | `started_at`, `ended_at` | Date column, date filter, duration |
| `overallScore` | `reports.overall_score` (null when no report yet) | Score column, Progress Overview chart |

Errors: `401 UNAUTHORIZED`, `500 SERVER_ERROR` → the page shows "Không tải được lịch sử" + Try again (UC-11 AF5).


## Not deployed yet → sample data (W9)

`src/lib/history/client.ts` calls `GET /api/history`. While the route does not exist (Next.js answers
an HTML 404), the page shows the sample data with a notice, so staging keeps working. As soon as the
route is merged, the real data is used with no other change. JSON errors (401/500) show the error state.

## Bookmarks (UC-12, SCRUM-239)

```http
GET    /api/bookmarks                  → 200 { "bookmarks": [ … ] }, newest first
PUT    /api/bookmarks/{questionId}     → 200/201 (safe to repeat: no duplicate)
DELETE /api/bookmarks/{questionId}     → 200/204 (safe to repeat)
```

```json
{
  "bookmarks": [
    {
      "questionId": "…",
      "sessionId": "…",
      "question": "Kể về một lần bạn phải thuyết phục đồng đội…",
      "type": "behavioral",
      "targetPosition": "Frontend Developer Intern",
      "sessionStartedAt": "2026-11-30T08:00:00.000Z",
      "createdAt": "2026-12-02T09:12:00.000Z",
      "hasReport": true
    }
  ]
}
```

| Field | Source | Used for |
| --- | --- | --- |
| `questionId` | `questions.id` (unique per user + question) | key, remove icon |
| `sessionId`, `type`, `targetPosition`, `sessionStartedAt` | `interview_sessions` | row text, link |
| `question` | `questions.content` | row text |
| `hasReport` | completed and not a practice session | link to `/reports/{id}`, else `/interview/{id}` |

RLS: a user can only bookmark questions of their own sessions (`owns_question`). Bookmarks are
deleted with the question/session (on delete cascade, UC-17). `404 NOT_FOUND` for another user's
question. The Report page shows the icon only once `GET /api/bookmarks` answers (not with sample data).

The report timeline now includes `questionId` (one line in `report-builder.mjs`, Nhân's file), so the
Report page knows which question to bookmark.
