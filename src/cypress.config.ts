// Cypress system tests (PA5). Basic setup by Khang (SCRUM-292/293) so the tests can run before
// SCRUM-288; Tài extends it with code coverage and the shared login.
//
//   npm run test:system                  headless run, writes reports/system/results.json
//   npx cypress open                     interactive
// Values come from .env.test (copy .env.test.example), falling back to .env.local.
import { defineConfig } from "cypress";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { seedTasks } from "./cypress/plugins/seed-tasks.mjs";

// process.loadEnvFile never overrides a variable that is already set, so .env.test wins.
for (const file of [".env.test", ".env.local"]) if (existsSync(file)) process.loadEnvFile(file);

type RunTest = { title: string[]; state: string; duration?: number; attempts?: { state: string; wallClockDuration?: number }[] };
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
          state: t.state,
          duration: t.duration ?? t.attempts?.reduce((ms, a) => ms + (a.wallClockDuration ?? 0), 0) ?? 0,
        })),
    })),
  });
  const runs = results.runs ?? [];
  writeFileSync(
    "reports/system/results.json",
    JSON.stringify({ generatedAt: new Date().toISOString(), results: runs.map((r) => toSuite(r.spec.relative, r.tests)) }, null, 2),
  );
}

export default defineConfig({
  e2e: {
    baseUrl: process.env.CYPRESS_BASE_URL || "http://localhost:3000",
    specPattern: "cypress/e2e/**/*.cy.ts",
    supportFile: "cypress/support/e2e.ts",
    fixturesFolder: "cypress/fixtures",
    screenshotsFolder: "reports/system/screenshots",
    videosFolder: "reports/system/videos",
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
    expose: { AI_MOCK: process.env.AI_MOCK ?? "" },
    setupNodeEvents(on) {
      on("task", seedTasks());
      on("after:run", (results) => {
        if (results && "runs" in results) writeResults(results as unknown as RunResult);
      });
    },
  },
});
