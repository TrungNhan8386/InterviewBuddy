# Cypress system tests

Basic setup by Khang (SCRUM-292/293). Tài extends it with code coverage and the shared login (SCRUM-288).

## Run

1. Copy `.env.test.example` to `.env.test` and fill it in (ask Nhân for the values in a private message).
   `SUPABASE_SERVICE_ROLE_KEY` is needed because the tests reset the QA accounts before each test.
2. Start the app: `npm run dev` (or set `CYPRESS_BASE_URL` to another URL).
3. `npm run test:system` (headless, writes `reports/system/results.json`) or `npx cypress open`.

`npm run seed:reset` resets the QA accounts by hand (`npm run seed:reset -- uc17` for one account).

## Data

| Account | Used by | Data |
| --- | --- | --- |
| `qa.base@interviewbuddy.test` | most tests | 2 finished interviews with reports and feedback, 3 saved practice questions, 1 bookmark, 1 unfinished interview waiting for an answer, 1 new interview |
| `qa.uc17@interviewbuddy.test` | UC-17 only (it gets wiped) | 1 analysis, 1 finished interview with report, 1 bookmark |
| `qa.empty@interviewbuddy.test` | empty states, access by another user | nothing |

`cy.task('seed:reset', ['base'])` wipes and re-seeds only the listed accounts; `cy.task('seed:ids')` returns the fixed ids and texts
(`scripts/qa-seed.mjs`). Only these accounts are ever touched.

## AI

No test calls Gemini. `cypress/support/ai-stubs.ts` answers the AI routes in the browser with data that follows `docs/api/`
until Hưng's server-side `AI_MOCK` (SCRUM-285) exists. With `AI_MOCK=1` in `.env.test` the success stubs step aside;
error stubs always apply.

## Scenario names

`UC-xx-Sn [Fx]: what it checks` – `scripts/build-report.mjs` reads them to build `reports/feature-map.csv`.
Khang's list: `docs/test/SCRUM-294_SYSTEM_SCENARIOS_KHANG.md`.

CV fixtures: `cypress/fixtures/cv/` (regenerate with `python3 cypress/fixtures/cv/make-fixtures.py`).
