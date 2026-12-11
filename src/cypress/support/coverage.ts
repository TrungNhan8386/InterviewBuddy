// System test code coverage, browser side (SCRUM-288). Owner: Tài.
// With SYSTEM_TEST_COVERAGE=1 (set by npm run test:system) and a Chromium browser (Electron, Chrome,
// Edge), V8 precise coverage is turned on through the DevTools protocol before each spec file and
// taken after it. Only the app's own scripts (/_next/ on the base URL) are sent to the Node side
// (cypress/plugins/coverage.mjs), which maps them to the source files.

type ScriptCoverage = { scriptId: string; url: string; functions: unknown[] };

const enabled = () => String(Cypress.expose("COVERAGE") ?? "") === "1" && Cypress.browser.family === "chromium";

const cdp = <T = unknown>(command: string, params: Record<string, unknown> = {}) =>
  Cypress.automation("remote:debugger:protocol", { command, params }) as unknown as Promise<T>;

before(() => {
  if (!enabled()) return;
  cy.wrap(
    cdp("Profiler.enable").then(() => cdp("Profiler.startPreciseCoverage", { callCount: true, detailed: true })),
    { log: false },
  );
});

after(() => {
  if (!enabled()) return;
  const origin = new URL(String(Cypress.config("baseUrl"))).origin;
  cy.wrap(cdp("Profiler.takePreciseCoverage"), { log: false }).then((value) => {
    const { result } = value as { result: ScriptCoverage[] };
    const app = result.filter((s: ScriptCoverage) => s.url.startsWith(origin) && s.url.includes("/_next/"));
    cy.task("coverage:client", app, { log: false, timeout: 120000 });
    cy.wrap(cdp("Profiler.stopPreciseCoverage"), { log: false });
  });
});

export {};
