# Cypress system tests

Basic setup, seed data and the shared `cy.loginAs` by Khang (SCRUM-292/293). Code coverage and the tests of UC-01, 02, 03, 05, 07, 09, 13, 14, 15 by Tài (SCRUM-288/289).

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

## Code coverage (SCRUM-288)

`npm run test:system` measures statement, function and branch coverage of `app/`, `components/`, `lib/` and `proxy.ts` and writes
`reports/system/coverage/` (`coverage-summary.json` for `npm run test:report`, `coverage-final.json`, `index.html`).

- It uses V8 coverage, so nothing is instrumented and Turbopack is unchanged. Browser: `cypress/support/coverage.ts` (Electron, Chrome
  or Edge only). Server: the script starts `next dev` with `NODE_V8_COVERAGE` and, at the end, calls the test-only route
  `POST /api/test-coverage` (404 unless `SYSTEM_TEST_COVERAGE=1`). Both are mapped to the source files by
  `cypress/plugins/coverage.mjs` with `monocart-coverage-reports`.
- The server part is only measured when `npm run test:system` starts the app itself: stop your own `npm run dev` first.
- Files that no test loads are counted with 0 %. Left out: `app/ui-demo/`, `mock.ts` sample data, the coverage route.
- `SYSTEM_TEST_COVERAGE=0` turns coverage off (faster). `npx cypress open` never measures coverage.

## Scenario names

`UC-xx-Sn [Fx]: what it checks` – `scripts/build-report.mjs` reads them to build `reports/feature-map.csv`.
Lists: `docs/test/SCRUM-294_SYSTEM_SCENARIOS_KHANG.md` (Khang) and `docs/test/SCRUM-290_SYSTEM_SCENARIOS_TAI.md` (Tài).

CV fixtures: `cypress/fixtures/cv/` (regenerate with `python3 cypress/fixtures/cv/make-fixtures.py`).

## Fake Gemini on the server (SCRUM-291)

`npm run test:system` starts the app with `cypress/support/fake-gemini.cjs` (`NODE_OPTIONS=--require`) and a dummy `GEMINI_API_KEY`, so the real AI routes run in the tests (`uc18-ai-routes.cy.ts`) without a key, quota or network. Nothing in the app changes. `SYSTEM_TEST_FAKE_AI=0` turns it off; an app that was already running is not affected, and the UC-18 specs are then skipped. A request text containing `FAKE_AI_FAIL_<status>` makes the fake answer with that HTTP error.
