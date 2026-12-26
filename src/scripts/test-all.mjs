// npm run test:all (alias: npm test) – unit tests with coverage, then system tests, then the reports.
// Every step runs even if an earlier one fails, so reports/ is always written; the exit code is
// non-zero when any step failed.
import { spawnSync } from 'node:child_process';

const steps = [
  ['unit', ['run', 'test:unit']],
  ['system', ['run', 'test:system']],
  ['report', ['run', 'test:report']],
];
const failed = [];
for (const [name, args] of steps) {
  console.log(`\n=== test:${name} ===`);
  const { status } = spawnSync('npm', args, { stdio: 'inherit', shell: process.platform === 'win32' });
  if (status !== 0) failed.push(name);
}
console.log(failed.length ? `\ntest:all finished; failed steps: ${failed.join(', ')}` : '\ntest:all finished; all steps passed');
process.exit(failed.length ? 1 : 0);
