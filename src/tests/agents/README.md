# Testing agents

Run commands from `src`.

```sh
node tests/agents/run-agent.mjs --list
node tests/agents/run-agent.mjs UA-07
npm run test:unit
npm run test:report
node scripts/build-report.mjs --files UA-07
```

The runner reads `registry.json` and runs the selected legacy files and agent directory through the existing Vitest configuration. Missing paths and unknown agents fail. Vitest failures propagate through the exit code. Per-agent runs write isolated results and coverage under `reports/unit/agents/<ID>/`, leaving the aggregate report untouched. The full unit run produces the aggregate coverage consumed by `build-report.mjs`.

Each run writes `reports/unit/agents/<ID>.json` with start/finish times and exit code, matching the existing report builder. Previous JSON/JUnit results are cleared before starting Vitest so startup failures do not expose an earlier passing result as the new run.

UA-01 through UA-04 belong to Nhân. UA-05 through UA-08 belong to Hưng. Add new tests to the agent directory, and register additional legacy suites when appropriate. Component ownership and fixed coverage scope are defined by the existing registry and Vitest configuration. Read the corresponding prompt for the agent before editing.

Shared AI mock setup and scenarios are defined in `docs/api/AI_MOCK_CONTRACT.md` at the repository root. System tests with real persistence require the project's QA Supabase setup.
