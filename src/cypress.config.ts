// Cypress system tests (PA5). Basic setup by Khang (SCRUM-292/293); code coverage by Tài (SCRUM-288).
//
//   npm run test:system                  headless run, writes reports/system/results.json and, with
//                                        coverage on (default), reports/system/coverage/
//   npx cypress open                     interactive (no coverage)
// Values come from .env.test (copy .env.test.example), falling back to .env.local.
import { defineConfig } from "cypress";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { seedTasks } from "./cypress/plugins/seed-tasks.mjs";
import { coverageEnabled, coverageTasks } from "./cypress/plugins/coverage.mjs";
import { pdfTasks } from "./cypress/plugins/pdf-tasks.mjs";

// process.loadEnvFile never overrides a variable that is already set, so .env.test wins.
for (const file of [".env.test", ".env.local"]) if (existsSync(file)) process.loadEnvFile(file);

type RunTest = { title: string[]; state: string; duration?: number; attempts?: { state: string; wallClockDuration?: number; error?: { message?: string } | null }[] };
type RunResult = { runs?: { spec: { relative: string }; tests: RunTest[] }[] };

// reports/system/results.json in the mochawesome shape that scripts/build-report.mjs reads.
function writeResults(results: RunResult) {
  mkdirSync("reports/system", { recursive: true });
  const toSuite = (spec: string, tests: RunTest[]) => ({
    title: spec,
    tests: [],
    suites: [...new Set(tests.map((t) => t.title.slice(0, -1).join(" > ")))].map((suite) => ({
      title: suite,
      suites: [],
      tests: tests
        .filter((t) => t.title.slice(0, -1).join(" > ") === suite)
        .map((t) => ({
          title: t.title[t.title.length - 1],
          fullTitle: t.title.join(" "),
          state: t.state,
          // First line of the last error, so a failing run can be read from results.json.
          ...(t.state === "failed" ? { err: { message: (t.attempts?.at(-1)?.error?.message ?? "").split("\n")[0].slice(0, 300) } } : {}),
          duration: t.duration ?? t.attempts?.reduce((ms, a) => ms + (a.wallClockDuration ?? 0), 0) ?? 0,
        })),
    })),
  });
  const runs = results.runs ?? [];
  // stats as in a merged mochawesome report (Nhân's contract for build-report.mjs, PR #70).
  const all = runs.flatMap((r) => r.tests);
  const stats = {
    suites: runs.length,
    tests: all.length,
    passes: all.filter((t) => t.state === "passed").length,
    failures: all.filter((t) => t.state === "failed").length,
    pending: all.filter((t) => t.state === "pending" || t.state === "skipped").length,
  };
  writeFileSync(
    "reports/system/results.json",
    JSON.stringify({ generatedAt: new Date().toISOString(), stats, results: runs.map((r) => toSuite(r.spec.relative, r.tests)) }, null, 2),
  );
}

const baseUrl = process.env.CYPRESS_BASE_URL || "http://localhost:3000";

export default defineConfig({
  e2e: {
    baseUrl,
    specPattern: "cypress/e2e/**/*.cy.ts",
    supportFile: "cypress/support/e2e.ts",
    fixturesFolder: "cypress/fixtures",
    screenshotsFolder: "reports/system/screenshots",
    videosFolder: "reports/system/videos",
    // UC-14 downloads the report PDF here (git-ignored with the rest of reports/).
    downloadsFolder: "reports/system/downloads",
    video: false,
    viewportWidth: 1280,
    viewportHeight: 800,
    // The dev server compiles a page on its first visit.
    defaultCommandTimeout: 10000,
    pageLoadTimeout: 120000,
    retries: { runMode: 1, openMode: 0 },
    // Read in tests with cy.env(['SEED_USER_PASSWORD']) (not printed in the command log).
    env: { SEED_USER_PASSWORD: process.env.SEED_USER_PASSWORD },
    // Read in tests with Cypress.expose('AI_MOCK'). 1 = Hưng's server-side AI_MOCK is on (SCRUM-285);
    // otherwise the tests stub the AI routes in the browser.
    // COVERAGE: 1 = cypress/support/coverage.ts collects browser coverage (set by npm run test:system).
    expose: { AI_MOCK: process.env.AI_MOCK ?? "", COVERAGE: coverageEnabled() ? "1" : "", FAKE_AI: process.env.SYSTEM_TEST_FAKE_AI === "1" ? "1" : "" },
    setupNodeEvents(on) {
      const coverage = coverageTasks({ baseUrl });
      on("task", { ...seedTasks(), ...pdfTasks(), ...coverage.tasks });
      on("after:run", async (results) => {
        if (results && "runs" in results) writeResults(results as unknown as RunResult);
        if (coverageEnabled()) await coverage.generate();
      });
    },
  },
});
