# System test scenarios – Khang (SCRUM-293, SCRUM-294)

Cypress system tests for UC-04, UC-06, UC-08, UC-10, UC-11, UC-12, UC-16 and UC-17. This list is for Nguyên to check `reports/feature-map.csv` (functional coverage, decision 7). Scenario names follow `UC-xx-Sn [Fx]: ...`, so `scripts/build-report.mjs` maps them to the features F1–F11 of the Use-Case Model.

## Summary

| UC | Name | Feature | Scenarios | Spec file |
| :- | :- | :- | -: | :- |
| UC-04 | Analyze CV–JD fit | F2 | 10 | `cypress/e2e/uc04-analyze-fit.cy.ts` |
| UC-06 | Conduct mock interview | F4 | 10 | `cypress/e2e/uc06-conduct-interview.cy.ts` |
| UC-08 | View answer feedback | F6 | 7 | `cypress/e2e/uc08-answer-feedback.cy.ts` |
| UC-10 | Practice targeted questions | F8 | 8 | `cypress/e2e/uc10-practice.cy.ts` |
| UC-11 | View history and progress | F9 | 8 | `cypress/e2e/uc11-history.cy.ts` |
| UC-12 | Bookmark a question | F9 | 7 | `cypress/e2e/uc12-bookmark.cy.ts` |
| UC-16 | View shared report | F11 | 7 | `cypress/e2e/uc16-shared-report.cy.ts` |
| UC-17 | Delete personal data | F1 | 7 | `cypress/e2e/uc17-delete-data.cy.ts` |
| **Total** | | F1, F2, F4, F6, F8, F9, F11 | **64** | |

Result of the last full run (local Supabase with every migration, `next dev`, Cypress 16.5.1): **64/64 passed**. Functional coverage of this part: 7 of 11 features (F1, F2, F4, F6, F8, F9, F11). F3, F5, F7 and F10 are in Tài's UCs (SCRUM-289).

## Scenarios

### UC-04 Analyze CV–JD fit

| Scenario | Feature | What it checks |
| :- | :- | :- |
| UC-04-S1 | F2 | The form explains what is missing and Analyze stays disabled |
| UC-04-S2 | F2 | JD length limits: 29 too short, 30 and 3,000 accepted, 3,001 too long |
| UC-04-S3 | F2 | A text PDF is read, analysed, and the result is saved to the account |
| UC-04-S4 | F2 | A scanned PDF shows a warning and the pasted CV text is used instead |
| UC-04-S5 | F2 | A broken PDF and a non-PDF file are rejected with a clear message |
| UC-04-S6 | F2 | When the AI fails the error is shown and Try again gets the result |
| UC-04-S7 | F2 | The daily AI limit is explained and nothing is saved |
| UC-04-S8 | F2 | Choosing English shows the result in English |
| UC-04-S9 | F2 | An older saved analysis (no coaching section) opens again without a crash or a new AI call |
| UC-04-S10 | F2 | The analysis page fits a 360 px phone screen |

### UC-06 Conduct mock interview

| Scenario | Feature | What it checks |
| :- | :- | :- |
| UC-06-S1 | F4 | Reopening an unfinished interview shows the waiting question, progress and timer |
| UC-06-S2 | F4 | An empty answer is not sent |
| UC-06-S3 | F4 | The answer box accepts 12,000 characters and blocks 12,001 |
| UC-06-S4 | F4 | A sent answer is saved and the interview continues with the next question |
| UC-06-S5 | F4 | Ending before any answer asks for confirmation, closes the interview and goes to the Dashboard |
| UC-06-S6 | F4 | When the AI cannot write the first question, the chat shows the error and Try again |
| UC-06-S7 | F4 | A wrong interview id shows that the interview was not found |
| UC-06-S8 | F4 | Another user cannot open someone else's interview |
| UC-06-S9 | F4 | The chat fits a 360 px phone screen |
| UC-06-S10 | F4 | Ending after some answers closes the session and shows the end screen |

### UC-08 View answer feedback

| Scenario | Feature | What it checks |
| :- | :- | :- |
| UC-08-S1 | F6 | The report opens the saved feedback of a technical answer with its scores |
| UC-08-S2 | F6 | A behavioral answer in English shows the STAR score and the STAR outline |
| UC-08-S3 | F6 | After an answer is sent, the chat shows its feedback and Continue interview |
| UC-08-S4 | F6 | When the AI fails, the answer stays saved and the user can retry or continue without feedback |
| UC-08-S5 | F6 | Back to report returns from the feedback page to the report |
| UC-08-S6 | F6 | An answer that does not exist or belongs to someone else is not shown |
| UC-08-S7 | F6 | The daily AI limit message is shown and the interview can still continue |

### UC-10 Practice targeted questions

| Scenario | Feature | What it checks |
| :- | :- | :- |
| UC-10-S1 | F8 | The report groups the saved practice questions by the two weakest criteria |
| UC-10-S2 | F8 | Practice this question opens a practice session without a time limit |
| UC-10-S3 | F8 | A practice session for all questions moves to the next saved question after Continue |
| UC-10-S4 | F8 | Finishing a single practice question ends the session and links back to the report |
| UC-10-S5 | F8 | A report without saved questions generates a new practice set |
| UC-10-S6 | F8 | When the daily AI limit is reached the page explains it without Try again |
| UC-10-S7 | F8 | When the AI is unavailable, Try again generates the questions |
| UC-10-S8 | F8 | Starting the same practice question twice reopens the open session instead of a new one |

### UC-11 View history and progress

| Scenario | Feature | What it checks |
| :- | :- | :- |
| UC-11-S1 | F9 | Lists every session newest first with type, status and score |
| UC-11-S2 | F9 | Filters the sessions by interview type |
| UC-11-S3 | F9 | The 7-day filter hides older sessions and Clear filters shows all again |
| UC-11-S4 | F9 | The progress overview shows average, best and latest score |
| UC-11-S5 | F9 | View report opens the report and Continue reopens an unfinished interview |
| UC-11-S6 | F9 | A new account sees the empty state with Start New Interview |
| UC-11-S7 | F9 | A server error shows a message and Try again loads the list |
| UC-11-S8 | F9 | The history page fits a 360 px screen |

### UC-12 Bookmark a question

| Scenario | Feature | What it checks |
| :- | :- | :- |
| UC-12-S1 | F9 | The report shows which questions are already bookmarked |
| UC-12-S2 | F9 | Bookmarking a question on the report adds it to History > Bookmarked questions |
| UC-12-S3 | F9 | Removing a bookmark on the report is kept after reloading |
| UC-12-S4 | F9 | A bookmark can be removed from the History bookmark list |
| UC-12-S5 | F9 | When saving fails the icon goes back and an error is shown |
| UC-12-S6 | F9 | An account without bookmarks sees the empty bookmark list |
| UC-12-S7 | F9 | Another user cannot bookmark a question that is not theirs |

### UC-16 View shared report

| Scenario | Feature | What it checks |
| :- | :- | :- |
| UC-16-S1 | F11 | A mentor opens the link without an account and sees the read-only report |
| UC-16-S2 | F11 | The shared copy hides the candidate's answers and every edit control |
| UC-16-S3 | F11 | After the candidate stops sharing, the old link says it is no longer available |
| UC-16-S4 | F11 | A wrong or malformed token shows the same unavailable message |
| UC-16-S5 | F11 | When the service fails the page offers Try again, which then opens the report |
| UC-16-S6 | F11 | Sharing again after stopping gives a new link and only the new one works |
| UC-16-S7 | F11 | The shared report fits a 360 px phone screen |

### UC-17 Delete personal data

| Scenario | Feature | What it checks |
| :- | :- | :- |
| UC-17-S1 | F1 | The dialog lists what will be deleted and warns that share links stop working |
| UC-17-S2 | F1 | Delete stays disabled until exactly DELETE is typed |
| UC-17-S3 | F1 | Cancel closes the dialog and keeps every session |
| UC-17-S4 | F1 | Confirming deletes sessions and analyses but keeps the account signed in |
| UC-17-S5 | F1 | After deletion the old share link no longer opens |
| UC-17-S6 | F1 | When the server fails the dialog stays open, says nothing was deleted and offers Try again |
| UC-17-S7 | F1 | The preferred language and the account are kept after deletion |

## Test data and AI

- `cy.task('seed:reset')` (or `npm run seed:reset`) wipes and re-seeds three QA accounts before each test: `qa.base` (history, reports, feedback, practice questions, a bookmark, an unfinished interview), `qa.uc17` (only for the UC-17 deletion tests) and `qa.empty` (no data, for empty states). Real users are never touched. Ids and texts: `scripts/qa-seed.mjs`.
- No test calls Gemini. Until Hưng's `AI_MOCK` (SCRUM-285) is ready, the AI routes (`/api/analyze-fit`, `/api/evaluate-answer` POST, `/api/practice/generate`, `/api/interview/next` errors) are answered in the browser by `cypress/support/ai-stubs.ts`, following the contracts in `docs/api/`. With `AI_MOCK=1` the success stubs step aside. Everything else (Supabase, RLS, sessions, answers, reports, bookmarks, share links, PDF reading, data deletion) runs for real.
- The multi-question chat flow uses a practice session, whose questions are saved before it starts, so the real `/api/interview/next` serves them without the AI.
- Error cases (server errors, AI unavailable, daily AI limit) are stubbed per test; BVA cases: JD 29/30/3,000/3,001 characters, answer 12,000/12,001 characters, the confirmation word `DELETE`.

## Bug found by these tests

- **SCRUM-295 / UC-04-S9:** "Xem lại" (View again) on `/analysis` crashed the page (`Cannot read properties of undefined (reading 'beforeInterview')`) for analyses saved before the coaching section existed (27/10). Fixed in `src/lib/analysis/storage.ts`: the coaching section is rebuilt from the saved skill lists.
