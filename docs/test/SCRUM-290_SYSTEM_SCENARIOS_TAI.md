# System test scenarios – Tài (SCRUM-289, SCRUM-290)

Cypress system tests for UC-01, UC-02, UC-03, UC-05, UC-07, UC-09, UC-13, UC-14 and UC-15. This list is for Nguyên to check `reports/feature-map.csv` (functional coverage, decision 7). Scenario names follow `UC-xx-Sn [Fx]: ...`, so `scripts/build-report.mjs` maps them to the features F1–F11 of the Use-Case Model.

## Summary

| UC | Name | Feature | Scenarios | Spec file |
| :- | :- | :- | -: | :- |
| UC-01 | Sign up | F1 | 7 | `cypress/e2e/uc01-sign-up.cy.ts` |
| UC-02 | Log in | F1 | 8 | `cypress/e2e/uc02-log-in.cy.ts` |
| UC-03 | Manage profile | F1 | 8 | `cypress/e2e/uc03-manage-profile.cy.ts` |
| UC-05 | Set up mock interview | F3 | 9 | `cypress/e2e/uc05-setup-interview.cy.ts` |
| UC-07 | Answer by voice | F5 | 8 | `cypress/e2e/uc07-answer-by-voice.cy.ts` |
| UC-09 | View interview report | F7 | 13 | `cypress/e2e/uc09-view-report.cy.ts` |
| UC-13 | Get a practice plan | F10 | 9 | `cypress/e2e/uc13-practice-plan.cy.ts` |
| UC-14 | Export report as PDF | F11 | 7 | `cypress/e2e/uc14-export-pdf.cy.ts` |
| UC-15 | Share report by link | F11 | 8 | `cypress/e2e/uc15-share-report.cy.ts` |
| UC-18 Real AI routes (fake Gemini, SCRUM-291) | UC-18 | F4, F5, F7, F8 | 9 | AI routes through the test-only fake Gemini |
| **Total** | | F1, F3, F4, F5, F7, F8, F10, F11 | **86** | |

Functional coverage of this part: 6 of 11 features (F1, F3, F5, F7, F10, F11). Together with Khang's part (F1, F2, F4, F6, F8, F9, F11, `SCRUM-294_SYSTEM_SCENARIOS_KHANG.md`) every feature F1–F11 has at least one scenario.

## What is real and what is stubbed

- Real: Supabase Auth for log-in, profiles, sessions, answers, reports, the report PDF, share links, and the planning API checks that need no AI (no plan yet, date more than 30 days away, general-plan question).
- Stubbed in the browser: the Supabase sign-up call (no real accounts or e-mails), the AI routes (`/api/interview/next`, `/api/evaluate-answer`, creating and re-planning a practice plan, and the plan that comes from them) until Hưng's AI_MOCK (SCRUM-285), the speech recognition of UC-07 (no microphone in Cypress), and the error cases.

## Scenarios

### UC-01 Sign up

| Scenario | Feature | What it checks |
| :- | :- | :- |
| UC-01-S1 | F1 | Passwords that do not match are rejected before anything is sent |
| UC-01-S2 | F1 | The password field asks for at least 8 characters and a weak password from the service is explained |
| UC-01-S3 | F1 | A valid sign-up sends the trimmed e-mail, shows the confirmation message and clears the passwords |
| UC-01-S4 | F1 | An e-mail that already has an account gets the same message, so accounts cannot be guessed |
| UC-01-S5 | F1 | Switching between sign-up and log-in clears the passwords and the messages |
| UC-01-S6 | F1 | An expired or used confirmation link brings the user back to the form with an explanation |
| UC-01-S7 | F1 | The sign-up form fits a 360 px phone screen |

### UC-02 Log in

| Scenario | Feature | What it checks |
| :- | :- | :- |
| UC-02-S1 | F1 | Correct e-mail and password open the Dashboard |
| UC-02-S2 | F1 | A wrong password shows one general message and stays on the log-in page |
| UC-02-S3 | F1 | Spaces around the e-mail are ignored |
| UC-02-S4 | F1 | An account whose e-mail is not confirmed yet is told to confirm it first |
| UC-02-S5 | F1 | When the log-in service cannot be reached the user stays on the page with an error |
| UC-02-S6 | F1 | Private pages send a signed-out visitor to the log-in page |
| UC-02-S7 | F1 | A signed-in user who opens the log-in page goes to the Dashboard |
| UC-02-S8 | F1 | Log out ends the session, and private pages ask to log in again |

### UC-03 Manage profile

| Scenario | Feature | What it checks |
| :- | :- | :- |
| UC-03-S1 | F1 | The profile page shows the saved goals of the signed-in user |
| UC-03-S2 | F1 | Changes are saved, confirmed and still there after reloading the page |
| UC-03-S3 | F1 | A field of study or position made only of spaces is not saved |
| UC-03-S4 | F1 | Cancel puts back the saved values |
| UC-03-S5 | F1 | When saving fails the typed values stay on the form with an error |
| UC-03-S6 | F1 | Text fields stop at 120 characters |
| UC-03-S7 | F1 | The saved position and language are used to fill in a new interview |
| UC-03-S8 | F1 | The profile page fits a 360 px phone screen |

### UC-05 Set up mock interview

| Scenario | Feature | What it checks |
| :- | :- | :- |
| UC-05-S1 | F3 | The form starts from the profile and the preview follows every choice |
| UC-05-S2 | F3 | An empty position and a missing date are explained and nothing is created |
| UC-05-S3 | F3 | A date in the past is refused, today is accepted |
| UC-05-S4 | F3 | A valid setup saves the session with the chosen settings and opens the interview |
| UC-05-S5 | F3 | Clicking Start twice creates only one session |
| UC-05-S6 | F3 | When the server cannot create the session the form stays filled in with a message |
| UC-05-S7 | F3 | Choosing voice explains how it works and saves the voice answer mode |
| UC-05-S8 | F3 | A browser without speech recognition can only choose typing |
| UC-05-S9 | F3 | The setup page fits a 360 px phone screen |

### UC-07 Answer by voice

| Scenario | Feature | What it checks |
| :- | :- | :- |
| UC-07-S1 | F5 | The microphone button starts listening in the interview language and locks Send until it stops |
| UC-07-S2 | F5 | Recognised words appear in the answer box while speaking and stay there after Stop |
| UC-07-S3 | F5 | The edited transcript is what is sent, saved as a voice answer with its speaking time |
| UC-07-S4 | F5 | Speech is added after text already typed, with one space between them |
| UC-07-S5 | F5 | When microphone access is refused, the page explains how to allow it and typing still works |
| UC-07-S6 | F5 | If nothing is said the microphone stops by itself after 7 seconds and the box is left exactly as it was |
| UC-07-S7 | F5 | A network error while speaking keeps the words recognised so far |
| UC-07-S8 | F5 | A browser without speech recognition hides the microphone and keeps typing |

### UC-09 View interview report

| Scenario | Feature | What it checks |
| :- | :- | :- |
| UC-09-S1 | F7 | The overview shows the overall score, interview type, duration and answered questions |
| UC-09-S2 | F7 | Scores by criterion leave out STAR for a technical interview and explain why |
| UC-09-S3 | F7 | The summary lists strengths and areas to improve, and the speaking indicators explain typed answers |
| UC-09-S4 | F7 | The timeline lists every question and an answered one opens its saved feedback |
| UC-09-S5 | F7 | An English interview shows its report in English, with the STAR criterion |
| UC-09-S6 | F7 | An unfinished interview has no report yet and links back to the interview |
| UC-09-S7 | F7 | Another user cannot open someone else's report |
| UC-09-S8 | F7 | When the server fails, Try again loads the report |
| UC-09-S9 | F7 | The report fits a 360 px phone screen |
| UC-09-S10 | F7 | The Reports menu lists only finished interviews and opens a report |
| UC-09-S11 | F7 | An account without a finished interview sees the empty Reports page |
| UC-09-S12 | F7 | When the list cannot be loaded, Try again loads the Reports page |
| UC-09-S13 | F7 | The Reports page fits a 360 px phone screen |

### UC-13 Get a practice plan

| Scenario | Feature | What it checks |
| :- | :- | :- |
| UC-13-S1 | F10 | Without a plan the page explains what to do, and asks for the interview date first |
| UC-13-S2 | F10 | An interview date more than 30 days away is refused by the server without calling the AI |
| UC-13-S3 | F10 | A new plan has one task per day up to the interview, starting today, aimed at the weak criteria |
| UC-13-S4 | F10 | Without a scored report the server asks to confirm a general plan for the target position |
| UC-13-S5 | F10 | Ticking a task saves it, updates the progress and it is still ticked after reloading |
| UC-13-S6 | F10 | When saving a task fails, the tick goes back and the page says it was not saved |
| UC-13-S7 | F10 | After missed days the plan is re-planned once on entry, keeping what was done |
| UC-13-S8 | F10 | When the AI is unavailable an error is shown and the current plan is kept |
| UC-13-S9 | F10 | The practice plan fits a 360 px phone screen |

### UC-14 Export report as PDF

| Scenario | Feature | What it checks |
| :- | :- | :- |
| UC-14-S1 | F11 | Export PDF downloads a PDF file named after the date of the interview |
| UC-14-S2 | F11 | While the PDF is being made the button says so and cannot be clicked again |
| UC-14-S3 | F11 | The PDF holds the scores, summary and questions, but not the candidate's answers |
| UC-14-S4 | F11 | When the PDF cannot be made the report stays on screen and Export PDF works again |
| UC-14-S5 | F11 | An English report is exported in English |
| UC-14-S6 | F11 | An unfinished interview cannot be exported |
| UC-14-S7 | F11 | Only the owner can download the PDF (signed out: 401, another user: 404) |

### UC-15 Share report by link

| Scenario | Feature | What it checks |
| :- | :- | :- |
| UC-15-S1 | F11 | The dialog explains what is shared, and Cancel creates no link |
| UC-15-S2 | F11 | Create link shows a link that opens the read-only report |
| UC-15-S3 | F11 | Copy link puts the full link on the clipboard |
| UC-15-S4 | F11 | Opening the dialog again shows the same active link instead of making a new one |
| UC-15-S5 | F11 | Stop sharing asks for confirmation, then the old link no longer opens |
| UC-15-S6 | F11 | Cancelling Stop sharing keeps the link working |
| UC-15-S7 | F11 | When the share status cannot be loaded, Try again loads it |
| UC-15-S8 | F11 | When creating the link fails, an error is shown and no link exists |

### UC-18 Real AI routes (fake Gemini) — SCRUM-291

The app server answers Gemini calls from `cypress/support/fake-gemini.cjs`, so these scenarios run the real routes, providers and validators without a key. Skipped when the app was not started by `npm run test:system`.

| Scenario | Feature | What it checks |
| :- | :- | :- |
| UC-18-S1 | F5 | CV and JD analysis returns a fit score from the real route |
| UC-18-S2 | F5 | The analysis route maps provider errors (429, 503, 401) to its own error codes |
| UC-18-S3 | F4 | The interviewer writes questions (JSON and streamed), the answer gets feedback and a similar question |
| UC-18-S4 | F4 | A behavioral interview in English is scored with the STAR criterion |
| UC-18-S5 | F4 | AI errors while answering keep the answer and return a clear error code |
| UC-18-S6 | F7 | The report summary, practice set and practice plan come from the AI |
| UC-18-S7 | F7 | A general practice plan is written when the account has no scored report |
| UC-18-S8 | F7 | A failing summary leaves the report available |
| UC-18-S9 | F8 | The seeded behavioral report gets its practice set from the AI |
