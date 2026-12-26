import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests (Sprint 5 plan, decisions 2, 4, 7). Owner: Nhân. Jira: SCRUM-278.
// - Runs the legacy node:test files in tests/*.test.mjs (through tests/support/node-test-shim.mjs)
//   and the testing-agent folders tests/unit/UA-*/ in one run, so one coverage report counts both.
// - Coverage scope is fixed (do not change after Wed 9 Dec without the team): backend only.
//   Browser code (lib/interview-chat, lib/practice-view, lib/report-view, components, pages) is
//   measured by the system tests instead.
const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^node:test$/, replacement: here("./tests/support/node-test-shim.mjs") },
      { find: /^@\//, replacement: here("./") },
      // "server-only" throws outside React Server Components; route handlers are tested in plain Node.
      { find: /^server-only$/, replacement: here("./node_modules/server-only/empty.js") },
    ],
  },
  test: {
    environment: "node",
    // A test file that needs a DOM (React hooks of lib/) sets "@vitest-environment happy-dom" itself.
    include: ["tests/*.test.mjs", "tests/unit/UA-*/**/*.test.{ts,tsx,mts,mjs}"],
    exclude: ["tests/browser/**", "tests/system/**", "node_modules/**"],
    // DB tests start PGlite; several legacy files also read fixtures from ../docs.
    testTimeout: 30_000,
    hookTimeout: 60_000,
    reporters: ["default", "json", "junit"],
    outputFile: { json: "reports/unit/results.json", junit: "reports/unit/junit.xml" },
    coverage: {
      provider: "istanbul",
      reportsDirectory: "reports/unit/coverage",
      reporter: ["text-summary", "text", "html", "lcov", "json-summary", "json"],
      // config/ holds only JSON prompts and rubric (no statements); app/auth/callback is part of UA-04.
      include: ["lib/**/*.{ts,tsx,js,mjs}", "app/api/**/*.{ts,js,mjs}", "app/auth/**/*.{ts,js}", "config/**/*.{ts,js,mjs}"],
      exclude: [
        "lib/interview-chat/**",
        "lib/practice-view/**",
        "lib/report-view/**",
        "components/**",
        "app/**/page.tsx",
        "app/**/layout.tsx",
        "app/ui-demo/**",
        "scripts/**",
        // src/supabase holds only SQL migrations; "supabase/**" would also drop lib/supabase (UA-04).
        "supabase/migrations/**",
        "tests/**",
        "assets/**",
        "**/mock.ts",
        "**/*.d.ts",
        "**/*.d.mts",
      ],
    },
  },
});
