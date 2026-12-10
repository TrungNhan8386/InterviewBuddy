# SCRUM-229 integration contract

Implementation base: origin/main 6381853, fetched 4 December 2026. Backend owner: LGHung. UI owners: Tai (Practice Plan), Khang (History/Bookmarks). This describes local implementation, not a deployed service or passed shared-Supabase acceptance.

## Migrations

Apply all preceding migrations, then 20261204000000_planning_progress.sql, 20261204010000_history_bookmarks.sql, and 20261204020000_planning_review_fixes.sql to the selected test project. All three are transactional follow-up migrations; do not reapply the original CREATE TABLE migrations. Verify own-account and cross-account access before release. Never use service-role keys in frontend code. If the first two follow-ups are already applied, apply only 20261204020000_planning_review_fixes.sql next; it preserves the existing function ACLs and revalidates the stored payload constraint.

## Endpoints

All endpoints require the normal signed-in cookie or user bearer token. Responses use Cache-Control: no-store. No userId is accepted from clients.

| Method | URL | Input | Success |
| --- | --- | --- | --- |
| GET | /api/history | Optional type=hr/technical/behavioral, from/to=YYYY-MM-DD, inclusive Vietnam dates | {sessions:[...]} |
| GET | /api/bookmarks | none | {bookmarks:[...]} |
| PUT | /api/bookmarks/{questionId} | no body | {questionId,bookmarked:true} |
| DELETE | /api/bookmarks/{questionId} | no body | {questionId,bookmarked:false} |
| GET | /api/practice-plan | none | {plan:null or saved plan} |
| POST | /api/practice-plan | Existing generation contract | Existing {plan,alreadySaved} |
| PATCH | /api/practice-plan/{planId}/tasks/{date} | Exactly {"completed":true} or false | {plan:updated saved plan} |
| GET | /api/practice-plan/status | none | {plan,replan:{needed,reasons,missed,pendingDates}}; fields may be absent when no/expired plan |
| POST | /api/practice-plan/replan | no body | {plan,alreadySaved,changes} |

History returns the complete filtered session list, newest first; no silent first-page truncation. The current UI derives its chart from these same sessions, sorted in time order. Scores use the mean of persisted answer overall scores (same rounding as Report), falling back to a stored report; unfinished/unscored sessions have null scores. Missing startedAt falls back to createdAt. Bookmarks are own-only, newest first and idempotent; question deletion cascades. Bookmark hasReport is true only for completed sessions with scored answer feedback, so an empty completed session is not advertised as a usable report.

## Tai: completion and replan

Add PLAN_CHANGED and REQUEST_CANCELLED to the UI client error union/known-code mapping and provide localized labels. NO_SCORED_ANSWERS is a 409 context error. Do not collapse these into a generic unknown failure.

Use the UUID returned in plan.id plus task.date. Existing adapter task IDs are `${plan.id}:${task.date}`; split into the UUID and date if using this view model. The adapter preserves completed as done. PATCH does not change plan.id; it increments progressVersion only when the flag changes. Replace local state from the saved response. Disable repeated in-flight toggles. On network or save error, restore the previous checkbox state and show a localized message; GET the saved plan before retrying uncertain writes.

On page entry GET status. When replan.needed is true, call POST replan once, show a waiting state, then replace the displayed plan and explain changes. Never initiate AI from a GET or repeatedly retry on render. GET status can report reasons missed_days and scores_changed. If no plan exists, retain the existing explicit Generate flow and general-plan consent. An expired plan is readable and is not automatically replanned.

Replan only sends unfinished dates from today onward to Gemini. Completed and past tasks are preserved byte-for-byte. The original calendar remains complete, so past missed tasks remain visible. Metadata records handled missed dates to avoid repeated generation. All criterion scores participate in a stable report fingerprint, even when weakness ranking does not change. Legacy plans without metadata may need a one-time context refresh.

Claim compares plan ID and progressVersion atomically under the same profile lock as completion/finish. Completion is blocked during an active lease. An old tab cannot update a replacement plan. No database transaction remains open across the model call. The model never controls completion flags. Saved completed task strings are preserved exactly, including existing whitespace; generation output is still trimmed and validated before its first save. Shared-Supabase concurrent-client acceptance remains required.

## Error handling

Envelope: {error:{code,message}}. Localize by code; never display raw database/provider errors.

- 400 BAD_INPUT: correct UUID/date/filter/JSON fields; completion requires a boolean.
- 401 UNAUTHORIZED: sign in and reload.
- 404 NOT_FOUND: missing/foreign item; do not reveal account ownership.
- 409 PLAN_CHANGED: reload saved plan before another edit.
- 409 GENERATION_IN_PROGRESS: keep plan, wait and read again; no parallel generation loop.
- 409 GENERAL_PLAN_CONFIRMATION: offer a general plan; never silently infer consent.
- 429 PLAN_DAILY_LIMIT / AI_DAILY_LIMIT: reset at midnight Vietnam time; reads, bookmarks and completion do not consume generation/AI quota.
- AI_RATE_LIMITED, AI_TIMEOUT, INVALID_OUTPUT, AI_CONTENT_BLOCKED: keep the existing plan, show a specific message and allow an appropriate deliberate retry.
- DATABASE_NOT_READY / AI_NOT_CONFIGURED / AI_CONFIGURATION_ERROR: integrator configuration is required.
- SERVER_ERROR / LEASE_LOST: read saved data before retry; an acknowledgement can be lost after commit.
- REQUEST_CANCELLED: read the saved plan on resumption. No provider call starts after caller cancellation during quota checking.

Generation and replan share 3 plan starts per Vietnam day, including failed starts. AI allowance is reserved before each provider attempt. Cancellation during a quota reservation may leave that allowance reserved even if provider dispatch is subsequently skipped; no refund mechanism is claimed here. Invalid-output repair is limited to one within a shared 20-second generation deadline. Safety/configuration/quota errors are not automatically retried. Busy and cached responses do not consume new plan starts.

## Handoff acceptance

Khang: connect sessions and bookmarks using the existing client contract. Verify empty, filtered-empty, unfinished and error states; verify no sample-data fallback is being mistaken for API success.

Tai: connect completion PATCH, rollback/error handling, reload and the page-entry status/replan sequence. This branch intentionally does not merge the teammate UI branches. Calendar ICS, Dashboard reminders and interview-date prefill require named follow-up ownership before full UC-13 acceptance.

Integration checklist: two test accounts, migrated test schema, existing Gemini server configuration, UI branch integration; test refresh, stale tabs, two independent clients, quota exhaustion and AI failure. Capture before/after refresh and error screenshots. Never include .env, passwords, cookies or bearer tokens in evidence.

The UC-13 draft updates four scoped paragraphs in InterviewBuddy_Use_Case_Specification_v1.4_UC13_DRAFT.docx. It is a proposal for team review, not an approved specification baseline.

## Review verification (4 December 2026)

Follow-up review fixed the SQL null-plan-ID guard, a missing/null criterion accepted by normalization, trimming of stored completed task text, bookmark hasReport for empty completed sessions, and inconsistent/error-prone HTTP error handling. The first two migration files remain unchanged.

Production Next.js localhost probes: nine unsigned endpoint requests returned 401 UNAUTHORIZED with no-store JSON. Signed-in read-only probes using the configured test account returned 200 for plan/status and 503 DATABASE_NOT_READY for History/Bookmarks. These reads did not migrate cloud schema or evaluate a plan. Apply all required migrations and finish teammate UI/concurrent-client acceptance before claiming shared-Supabase completion.
