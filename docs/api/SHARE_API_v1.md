# Share API – v1 (UC-15 Share report by link, UC-16 View shared report)

Owner: Nguyen Tran Trung Nhan · Jira: SCRUM-251 (share link), SCRUM-252 (stop sharing) · Status: **ready for review**

Consumers: Nhân (Share dialog on the Report page), Khang (mentor page `/share/{token}`, SCRUM-231).

Code: `src/app/api/report/[sessionId]/share/route.ts` (owner), `src/app/api/share/[token]/route.ts` (mentor), `src/lib/report/report-share.mjs` (types in `report-share.d.mts`), dialog `src/components/report/ShareReport.tsx` with `src/lib/report-view/share-client.ts`. Migration: `src/supabase/migrations/20261205000000_report_share_links.sql`.

## 1. How it works

- A link is `/share/{token}`. The token is 32 random bytes from the OS generator in base64url: **43 characters**, `[A-Za-z0-9_-]`. It is not derived from the session id.
- **One active link per report.** Creating a link again returns the same link. Stopping sharing deletes the token, so the old link never works again, and sharing again makes a **new** token.
- When the link is created, the server saves a **shared copy** of the report in `reports.shared_report`. The mentor reads only this copy, through the database function `get_shared_report(token)` called with the anon key. The `reports` table itself stays closed to anyone but the owner (RLS), and no service_role key is used.
- The copy is refreshed each time the owner opens the report (`GET /api/report/{sessionId}`, also used by the PDF), so the mentor sees the same scores and summary as the owner.
- **The copy keeps:** settings (type, difficulty, language, duration), overview scores, the four criteria, speaking indicators (filler words: word and count only), the AI summary with strengths and improvements, and the timeline with each question, its topic, times, word count and scores.
- **The copy leaves out:** answer texts, the session id (`"shared"`) and answer ids (`null`), the target position from the JD (`null`), the trend against the owner's other sessions (`null`), the CV, the JD and the owner's email. Fields are copied from a fixed list, so a field added to the report later is not shared by accident.
- The report must have been opened once (the `reports` row exists) before it can be shared. The Share button is on the Report page, so this is always true in the app.

## 2. Owner: link of a report

```http
GET    /api/report/{sessionId}/share    ← current link, if any (UC-15 AF1)
POST   /api/report/{sessionId}/share    ← create the link, or return the active one
DELETE /api/report/{sessionId}/share    ← stop sharing (UC-15 AF2)
```

Sign-in as in the [Session API](INTERVIEW_SESSION_API_v1.md): the session cookie, or `Authorization: Bearer <access_token>`. Only the owner of the session can use these. No body. No AI call.

Response (`200`; `201` when POST created a new link), `Cache-Control: no-store`:

```json
{ "shared": true, "token": "Qm9x…43 chars", "url": "/share/Qm9x…", "sharedAt": "2026-12-04T09:00:00.000Z" }
```

```json
{ "shared": false, "token": null, "url": null, "sharedAt": null }
```

`url` is a path: the page adds its own origin (`location.origin + url`). DELETE always returns the `shared: false` form, also when the report was not shared.

Errors, `{ "error": { "code", "message" } }`:

| Status | code | When |
|---|---|---|
| 401 | `UNAUTHORIZED` | Not signed in |
| 404 | `NOT_FOUND` | Not a UUID, no such session, or another user's session |
| 409 | `SESSION_NOT_COMPLETED` | POST: the interview has not ended |
| 409 | `REPORT_NOT_READY` | POST: the report was never opened, so there is nothing to share yet |
| 409 | `NO_SCORED_ANSWERS` | POST: no answer has a score (same as the Report API) |
| 500 | `SERVER_ERROR` | Database error. Nothing was changed. |

## 3. Mentor: shared report (UC-16)

```http
GET /api/share/{token}
```

No account, no cookie needed (Khang's page calls it with `credentials: "omit"`). Read only: no AI call, nothing is written.

Response headers: `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`.

`200`:

```json
{
  "sharedAt": "2026-12-04T09:00:00.000Z",
  "report": { "sessionId": "shared", "generatedAt": "…", "settings": { "targetPosition": null, "…": "…" },
              "overview": { "trend": null, "…": "…" }, "criteria": {}, "structureApplies": false,
              "speaking": {}, "summary": {}, "timeline": [ { "answerId": null, "…": "…" } ] }
}
```

`report` has the shape of the [Report API](REPORT_API_v1.md) §3 response, with the fields of §1 above left out or set to `null`.

| Status | code | When |
|---|---|---|
| 404 | `LINK_NOT_AVAILABLE` | Malformed, unknown or revoked token, or the owner deleted their data (UC-17). The same answer for all, so tokens cannot be probed. |
| 500 | `SERVER_ERROR` | Database error |

## 4. Share dialog (Report page)

The **Share report** button opens a dialog in the language of the session:

1. On open it calls GET. If a link exists it shows the link, **Copy link** and **Stop sharing** (AF1).
2. Otherwise it explains what the mentor will and will not see, with **Create link** and **Cancel**.
3. **Copy link** shows "Link copied". If the browser blocks the clipboard, the link is selected for manual copy.
4. **Stop sharing** asks for confirmation first, then calls DELETE and says the old link no longer opens.
5. Errors show the message of the code and keep the report as it was. If loading the link fails, the dialog shows **Try again**.

With `NEXT_PUBLIC_INTERVIEW_MOCK=1` the button is disabled (there is no session to share).

## 5. How to test

- Unit tests: `npm test` (`tests/report-share.test.mjs`: token format, what the copy keeps and leaves out, create twice, race, stop and share again, errors, reader 404s, refresh of the copy).
- Against Supabase: `npm run test:share-api` (needs `.env.local` and the seed users). It creates a finished interview, opens the report, shares it, reads it without an account, checks that no answer text or id is in the copy, stops sharing, checks the old link returns 404, shares again with a new token, checks that another user gets 404, then deletes the test data.

## Change log

| Version | Date | Change |
|---|---|---|
| v1 | 04/12/2026 | First version |
