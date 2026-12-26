# Shared report – draft contract for UC-15 / UC-16 (for Nhân, W9)

Status: **draft from the UI side** (Khang, SCRUM-240). The read-only page `/share/{token}` is built
against this shape (sample states: `/share/x?demo=ready | unavailable | error | loading`).
Nhân owns the real API (SCRUM-251). Change anything here; the page only needs
`src/lib/shared-report/client.ts` updated.

## Page

`/share/{token}` – outside `app/(workspace)`, not in `proxy.ts` `protectedRoutes`, so no sign-in.
`noindex`, `Referrer-Policy: no-referrer`. The page sends the token only to `GET /api/share/{token}`
(with `credentials: "omit"`). A token that does not match `^[A-Za-z0-9_-]{16,128}$` is treated as
"link not available" without a request, so use e.g. 32 random bytes in base64url (43 characters).

## Proposed request (no sign-in)

```http
GET /api/share/{token}
```

## Proposed response

```json
{
  "sharedAt": "2026-12-02T08:00:00.000Z",
  "report": { "...": "same shape as GET /api/report/{sessionId} (REPORT_API_v1.md)" }
}
```

Please leave out of `report` everything UC-16 step 3 says not to show: CV / JD text, e-mail and
account data. `report.sessionId` may be any opaque value. The page also blanks `timeline[].answerId`
and `timeline[].questionId`, so the mentor cannot open per-answer feedback (UC-16 AF3); you can
leave them out on the server too.

## Errors

| Case | Status | Body | Page |
| --- | --- | --- | --- |
| Token revoked or unknown (UC-16 AF1) | 404 | `{ "error": { "code": "LINK_NOT_AVAILABLE" } }` | "This link is no longer available", no report data |
| Report / session deleted (UC-17) | 404 | same as above | same |
| Anything else (UC-16 AF2) | 5xx | `{ "error": { "code": "SERVER_ERROR" } }` | message + "Try again" |

Revoked and unknown tokens must give the **same** answer, so tokens cannot be probed.
The API is read only: no `POST` / `PUT` / `DELETE` on `/api/share/*` (UC-16 AF3).

## Owner side (UC-15, for the "Share Report" button)

Suggested: `POST /api/report/{sessionId}/share` → `{ "token": "…", "url": "/share/…", "createdAt": "…" }`
(returns the active link if one exists, UC-15 AF1), `DELETE /api/report/{sessionId}/share` → revoke
(UC-15 AF2; sharing again creates a new token).
