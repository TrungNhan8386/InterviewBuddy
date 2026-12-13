// npm run test:system – Cypress system tests (Cypress setup: Khang SCRUM-292/293, Tài SCRUM-288).
// Writes reports/system/results.json (mochawesome shape) and reports/system/coverage/coverage-summary.json,
// which scripts/build-report.mjs reads. Until Cypress is configured this stops with a clear message.
//
// The app must answer at CYPRESS_BASE_URL (default http://localhost:3000). If nothing answers there and
// the address is local, this script starts `next dev` on that port, waits until it answers, runs Cypress
// and stops the server again (log: reports/system/server.log). A remote CYPRESS_BASE_URL is never started.
//
// Code coverage (SCRUM-288, Tài) is on by default; SYSTEM_TEST_COVERAGE=0 turns it off. The browser part is
// measured in any case; the server part only when this script starts the app (NODE_V8_COVERAGE), so stop
// your own `npm run dev` first if you want both. Output: reports/system/coverage/ (cypress/plugins/coverage.mjs).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

// Same files as cypress.config.ts, so CYPRESS_BASE_URL and SYSTEM_TEST_COVERAGE can live in .env.test.
for (const file of ['.env.test', '.env.local']) if (existsSync(file)) process.loadEnvFile(file);

const WINDOWS = process.platform === 'win32';
const START_TIMEOUT_MS = 180_000;

// npx is a .cmd file on Windows and needs a shell; one command string avoids Node's DEP0190 warning.
const quote = (arg) => (/^[\w./:=@-]+$/u.test(arg) ? arg : `"${arg.replaceAll('"', '\\"')}"`);
const npx = (args) => [['npx', ...args].map(quote).join(' '), { shell: true }];

const config = ['cypress.config.ts', 'cypress.config.mjs', 'cypress.config.js'].find((f) => existsSync(f));
if (!config) {
  console.error('[test:system] Cypress is not configured yet (no cypress.config.*). See SCRUM-288 (Tài).');
  process.exit(1);
}

// Results of an earlier run must never be reported as this run's (e.g. when Cypress stops before any spec).
rmSync('reports/system/results.json', { force: true });
mkdirSync('reports/system', { recursive: true });

const useFakeAi = process.env.SYSTEM_TEST_FAKE_AI !== '0';
delete process.env.SYSTEM_TEST_FAKE_AI; // set again below only when this script starts the app with the fake
const coverage = process.env.SYSTEM_TEST_COVERAGE !== '0';
const v8Dir = resolve('reports/system/.v8-server');
rmSync(v8Dir, { recursive: true, force: true });
if (coverage) process.env.SYSTEM_TEST_COVERAGE = '1';
else delete process.env.SYSTEM_TEST_COVERAGE;

// The Node process that runs the Cypress plugins (coverage mapping) can run out of memory with the default heap.
if (!/max-old-space-size/.test(process.env.NODE_OPTIONS ?? '')) {
  process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ''} --max-old-space-size=4096`.trim();
}

const baseUrl = new URL(process.env.CYPRESS_BASE_URL || 'http://localhost:3000');
const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(baseUrl.hostname);

/** True when anything answers at the base URL (any HTTP status: the dev server may still be compiling). */
async function answers() {
  try {
    await fetch(baseUrl, { redirect: 'manual', signal: AbortSignal.timeout(10_000) });
    return true;
  } catch {
    return false;
  }
}

let server = null;
function stopServer() {
  if (!server || server.exitCode !== null) return;
  // npx starts next as a child process: stop the whole tree.
  if (WINDOWS) spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  else {
    try { process.kill(-server.pid, 'SIGTERM'); } catch { /* already stopped */ }
  }
}
process.on('SIGINT', () => { stopServer(); process.exit(130); });

if (await answers()) {
  if (coverage) console.log(`[test:system] An app already answers at ${baseUrl.origin}: only browser coverage is measured. Stop it to measure the server code too.`);
} else {
  if (!isLocal) {
    console.error(`[test:system] ${baseUrl.origin} does not answer. Start the app there or change CYPRESS_BASE_URL.`);
    process.exit(1);
  }
  const port = baseUrl.port || '80';
  const log = openSync('reports/system/server.log', 'w');
  console.log(`[test:system] Nothing answers at ${baseUrl.origin}: starting "next dev -p ${port}" (log: reports/system/server.log)`);
  const [command, options] = npx(['next', 'dev', '-p', port]);
  // With coverage, the server writes V8 coverage to v8Dir (flushed by POST /api/test-coverage at the end of the run).
  const env = coverage ? { ...process.env, NODE_V8_COVERAGE: v8Dir, SYSTEM_TEST_V8_DIR: v8Dir } : { ...process.env };
  if (coverage) process.env.SYSTEM_TEST_V8_DIR = v8Dir;
  // SCRUM-291: the app server answers Gemini calls from cypress/support/fake-gemini.cjs (no key, no quota, no network),
  // so the real AI routes run in the tests. SYSTEM_TEST_FAKE_AI=0 turns it off. The key below is a dummy: the real
  // key from .env.local is never sent anywhere during the tests.
  if (useFakeAi) {
    const fake = resolve('cypress/support/fake-gemini.cjs').replaceAll('\\', '/');
    env.NODE_OPTIONS = `${env.NODE_OPTIONS ?? ''} --require ${fake}`.trim();
    env.GEMINI_API_KEY = 'fake-key-for-system-tests';
    env.SYSTEM_TEST_FAKE_AI = '1';
    process.env.SYSTEM_TEST_FAKE_AI = '1'; // Cypress reads it (cypress.config.ts → expose FAKE_AI) to run the specs that need the fake
    console.log('[test:system] AI calls of the app server are answered by cypress/support/fake-gemini.cjs.');
  }
  server = spawn(command, { ...options, stdio: ['ignore', log, log], detached: !WINDOWS, env });
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (!(await answers())) {
    if (server.exitCode !== null || Date.now() > deadline) {
      console.error(`[test:system] The app did not start within ${START_TIMEOUT_MS / 1000} s. See reports/system/server.log.`);
      stopServer();
      process.exit(1);
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  console.log('[test:system] The app answers. Running Cypress.');
}

const [command, options] = npx(['cypress', 'run', '--config-file', config, ...process.argv.slice(2)]);
const result = spawnSync(command, { ...options, stdio: 'inherit' });
stopServer();
process.exit(result.status ?? 1);
