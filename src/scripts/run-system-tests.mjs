// npm run test:system – Cypress system tests (Cypress setup: Khang SCRUM-292/293, Tài SCRUM-288).
// Writes reports/system/results.json (mochawesome shape) and reports/system/coverage/coverage-summary.json,
// which scripts/build-report.mjs reads. Until Cypress is configured this stops with a clear message.
//
// The app must answer at CYPRESS_BASE_URL (default http://localhost:3000). If nothing answers there and
// the address is local, this script starts `next dev` on that port, waits until it answers, runs Cypress
// and stops the server again (log: reports/system/server.log). A remote CYPRESS_BASE_URL is never started.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, rmSync } from 'node:fs';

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

if (!(await answers())) {
  if (!isLocal) {
    console.error(`[test:system] ${baseUrl.origin} does not answer. Start the app there or change CYPRESS_BASE_URL.`);
    process.exit(1);
  }
  const port = baseUrl.port || '80';
  const log = openSync('reports/system/server.log', 'w');
  console.log(`[test:system] Nothing answers at ${baseUrl.origin}: starting "next dev -p ${port}" (log: reports/system/server.log)`);
  const [command, options] = npx(['next', 'dev', '-p', port]);
  server = spawn(command, { ...options, stdio: ['ignore', log, log], detached: !WINDOWS, env: process.env });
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
