# AI mock contract v1 — SCRUM-285

Server providers select the shared transport in `src/lib/ai/mock.mjs` when `AI_MOCK=1`. No Gemini key is required. Authentication, input validation, quota accounting, reservations, persistence and API error mapping still run normally. Mock outputs are synthetic test data.

## Configuration

Set `AI_MOCK=1` in the environment of the app server before starting it. Restart after changing mock configuration. Cypress also reads this flag from `.env.test` to allow success requests through to the server. A server already running must have been started with the flag itself.

Mock mode is rejected when `VERCEL_ENV=production`, in both transport creation and API key selection. Keep `AI_MOCK` unset or `0` on production deployments. Preview deployments and local production builds can still use mock mode for testing.

`AI_MOCK_SCENARIO` selects one scenario for that server process. The default is `success`. Supported values are `success`, `rate_limit` (429), `unavailable` (503), `invalid_output` (malformed model JSON), `blocked` (SAFETY refusal), and `timeout` (wait until the provider AbortSignal expires). Unit tests inject an environment object per provider. Use separate server runs for different scenarios to avoid cross-test interference.

## Behavior

- Analysis returns requirements and source quotations in the existing Gemini schema. Scores are calculated by the application.
- Interview has twelve distinct prepared main questions per language, covering a 45-minute interview. JSON and SSE transports use the same decision. Saved-history checks and interview stopping rules remain in the engine.
- Feedback copies quotations from the saved answer and uses STAR only for behavioral questions.
- Practice returns three questions per requested criterion; similar practice returns one question and a tip.
- Planning follows the exact dates and criteria requested by the real planning service.
- Report returns a synthetic summary, strengths and improvements.

Generated comments, advice and outlines follow Vietnamese or English as requested. Quotations retain the exact source wording. Synthetic skill matches and scores are fixtures for application testing, rather than semantic evaluation of arbitrary CVs. The shared fixture module is ESM and is included in the existing `lib/ai/` statement coverage scope.

The `blocked` and `invalid_output` scenarios use Gemini-shaped SSE envelopes when the caller requests streaming. The real provider maps a safety refusal to `AI_CONTENT_BLOCKED` in both transports.

The fixtures reuse Tài's SCRUM-291 fake transport. Existing `FAKE_AI_FAIL_<status>` markers remain supported for compatibility with UC-18 system tests. Unknown scenarios and external URLs fail explicitly. With the flag off, the original injected or native fetch is used.

## Acceptance and handoff

Run the mock contract tests and the actual providers before freezing v1. Tài and Khang run their Cypress suites with `AI_MOCK=1`; verify successful AI requests reach real application routes. Test accounts and Supabase configuration are still required for persistence system tests. After adoption, preserve scenario names, existing API shapes and failure mapping. Any contract revision needs an explicit version change and updates to its consumers.

This document proposes v1 for team review. Team acceptance and shared Supabase execution must be recorded separately.
