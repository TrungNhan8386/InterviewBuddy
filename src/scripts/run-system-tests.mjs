// npm run test:system – Cypress system tests (owner: Tài, SCRUM-288).
// Writes reports/system/results.json (mochawesome) and reports/system/coverage/coverage-summary.json,
// which scripts/build-report.mjs reads. Until Cypress is configured this stops with a clear message.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';

const config = ['cypress.config.ts', 'cypress.config.mjs', 'cypress.config.js'].find((f) => existsSync(f));
if (!config) {
  console.error('[test:system] Cypress is not configured yet (no cypress.config.*). See SCRUM-288 (Tài).');
  process.exit(1);
}
mkdirSync('reports/system', { recursive: true });
const result = spawnSync('npx', ['cypress', 'run', '--config-file', config, ...process.argv.slice(2)], { stdio: 'inherit', shell: process.platform === 'win32' });
process.exit(result.status ?? 1);
