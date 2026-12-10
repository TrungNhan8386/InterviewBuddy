#!/usr/bin/env node
// Builds reports/summary.md and the CSV files of section c.4 from one test run (Sprint 5 plan, decisions 1, 2, 7).
// Owner: Nhân. Jira: SCRUM-278. Run: npm run test:report (test:all runs it at the end).
// Reads what exists and says what is missing; it never runs tests itself.
//   reports/unit/results.json, reports/unit/coverage/coverage-final.json + coverage-summary.json  (Vitest)
//   reports/system/results.json (mochawesome merge), reports/system/coverage/coverage-summary.json  (Cypress)
// Writes reports/summary.md, reports/agents.csv, reports/test-results.csv, reports/feature-map.csv.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'reports');
const FEATURES = 11; // F1–F11 of the use-case model

const readJson = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null);
const csv = (rows) => rows.map((r) => r.map((v) => (/[",\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : (v ?? ''))).join(',')).join('\n') + '\n';
const pct = (covered, total) => (total ? Math.round((covered / total) * 10000) / 100 : 100);
const fmt = (m) => (m ? `${m.pct.toFixed(2)}% (${m.covered}/${m.total})` : 'n/a');

// Statement, function (method) and branch counts of one Istanbul file entry.
function fileMetrics(entry) {
  const s = Object.values(entry.s);
  const f = Object.values(entry.f);
  const b = Object.values(entry.b).flat();
  return {
    statements: { covered: s.filter((n) => n > 0).length, total: s.length },
    functions: { covered: f.filter((n) => n > 0).length, total: f.length },
    branches: { covered: b.filter((n) => n > 0).length, total: b.length },
  };
}

function sum(list) {
  const out = {};
  for (const key of ['statements', 'functions', 'branches']) {
    const covered = list.reduce((n, m) => n + m[key].covered, 0);
    const total = list.reduce((n, m) => n + m[key].total, 0);
    out[key] = { covered, total, pct: pct(covered, total) };
  }
  return out;
}

const fromSummary = (s) => s && Object.fromEntries(['statements', 'functions', 'branches', 'lines'].map((k) => [k, { covered: s.total[k].covered, total: s.total[k].total, pct: s.total[k].pct }]));

// ---- unit ----
const registry = readJson(join(ROOT, 'tests/agents/registry.json'));
const unitResults = readJson(join(OUT, 'unit/results.json'));
const unitFinal = readJson(join(OUT, 'unit/coverage/coverage-final.json'));
const unitTotal = fromSummary(readJson(join(OUT, 'unit/coverage/coverage-summary.json')));

const srcPath = (abs) => relative(ROOT, abs).replace(/\\/g, '/');
const inAgent = (agent, file) => agent.components.some((c) => (c.endsWith('/') ? file.startsWith(c) : file === c));
const testFileOf = (abs) => srcPath(abs);

const unitTests = (unitResults?.testResults ?? []).flatMap((file) =>
  file.assertionResults.map((t) => ({ file: testFileOf(file.name), name: [...t.ancestorTitles, t.title].join(' > '), status: t.status, ms: Math.round(t.duration ?? 0) })),
);

const agents = (registry?.agents ?? []).map((agent) => {
  const files = Object.entries(unitFinal ?? {}).map(([abs, entry]) => [srcPath(abs), entry]).filter(([file]) => inAgent(agent, file));
  const tests = unitTests.filter((t) => t.file.startsWith(`${agent.testDir}/`) || agent.legacyTests?.includes(t.file));
  const own = readJson(join(OUT, `unit/agents/${agent.id}.json`));
  return {
    ...agent,
    files: files.map(([file, entry]) => ({ file, ...fileMetrics(entry) })),
    coverage: files.length ? sum(files.map(([, entry]) => fileMetrics(entry))) : null,
    tests: tests.length,
    passed: tests.filter((t) => t.status === 'passed').length,
    failed: tests.filter((t) => t.status === 'failed').length,
    lastRun: own?.finishedAt ?? null,
  };
});

// ---- system ----
const sysResults = readJson(join(OUT, 'system/results.json'));
const sysTotal = fromSummary(readJson(join(OUT, 'system/coverage/coverage-summary.json')));
const walk = (suite, parents = []) => [
  ...(suite.tests ?? []).map((t) => ({ suite: parents.join(' > '), name: t.title, status: t.state ?? (t.pass ? 'passed' : t.fail ? 'failed' : 'pending'), ms: t.duration ?? 0 })),
  ...(suite.suites ?? []).flatMap((s) => walk(s, [...parents, s.title].filter(Boolean))),
];
const sysTests = (sysResults?.results ?? []).flatMap((r) => walk(r));
// Scenario names follow "UC-08-S3 [F5]: description" (decision 7).
const SCENARIO = /^(UC-\d{2})-S(\d+)\s*\[(F\d{1,2}(?:\s*,\s*F\d{1,2})*)\]/;
const scenarios = sysTests.map((t) => {
  const m = SCENARIO.exec(t.name);
  return { ...t, uc: m?.[1] ?? '', scenario: m ? `${m[1]}-S${m[2]}` : '', features: m ? m[3].split(/\s*,\s*/) : [] };
});
const features = [...new Set(scenarios.flatMap((s) => s.features))].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));

// ---- write ----
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'agents.csv'), csv([
  ['id', 'name', 'owner', 'components', 'test_dir', 'prompt', 'tests', 'passed', 'failed', 'statements_pct', 'functions_pct', 'branches_pct'],
  ...agents.map((a) => [a.id, a.name, a.owner, a.components.join(' '), a.testDir, a.prompt, a.tests, a.passed, a.failed, a.coverage?.statements.pct ?? '', a.coverage?.functions.pct ?? '', a.coverage?.branches.pct ?? '']),
]));
const agentOf = (file) => agents.find((a) => file.startsWith(`${a.testDir}/`) || a.legacyTests?.includes(file))?.id ?? '';
writeFileSync(join(OUT, 'test-results.csv'), csv([
  ['level', 'agent_or_uc', 'scenario', 'file_or_suite', 'name', 'status', 'duration_ms'],
  ...unitTests.map((t) => ['unit', agentOf(t.file), '', t.file, t.name, t.status, t.ms]),
  ...scenarios.map((s) => ['system', s.uc, s.scenario, s.suite, s.name, s.status, s.ms]),
]));
writeFileSync(join(OUT, 'feature-map.csv'), csv([
  ['scenario', 'uc', 'features', 'name', 'status'],
  ...scenarios.map((s) => [s.scenario, s.uc, s.features.join(' '), s.name, s.status]),
]));

const count = (list) => ({ total: list.length, passed: list.filter((t) => t.status === 'passed').length, failed: list.filter((t) => t.status === 'failed').length });
const u = count(unitTests);
const st = count(sysTests);
const lines = [
  '# InterviewBuddy – automated test summary',
  '',
  `Generated: ${new Date().toISOString()}`,
  '',
  'Unit and system results are reported separately (PA5); both come from the same run of `npm run test:all`.',
  '',
  '## Tests',
  '',
  '| Level | Tests | Passed | Failed |',
  '| :- | -: | -: | -: |',
  `| Unit (Vitest) | ${unitResults ? u.total : 'not run'} | ${unitResults ? u.passed : ''} | ${unitResults ? u.failed : ''} |`,
  `| System (Cypress) | ${sysResults ? st.total : 'not run'} | ${sysResults ? st.passed : ''} | ${sysResults ? st.failed : ''} |`,
  '',
  '## Coverage (Istanbul)',
  '',
  '| Level | Statements | Methods (functions) | Branches |',
  '| :- | -: | -: | -: |',
  `| Unit | ${fmt(unitTotal?.statements)} | ${fmt(unitTotal?.functions)} | ${fmt(unitTotal?.branches)} |`,
  `| System | ${fmt(sysTotal?.statements)} | ${fmt(sysTotal?.functions)} | ${fmt(sysTotal?.branches)} |`,
  '',
  'Scope: see `vitest.config.mts` (unit) and the Cypress configuration (system).',
  '',
  '## Testing agents (unit)',
  '',
  '| Agent | Owner | Tests | Passed | Failed | Statements | Methods | Branches |',
  '| :- | :- | -: | -: | -: | -: | -: | -: |',
  ...agents.map((a) => `| ${a.id} ${a.name} | ${a.owner} | ${a.tests} | ${a.passed} | ${a.failed} | ${fmt(a.coverage?.statements)} | ${fmt(a.coverage?.functions)} | ${fmt(a.coverage?.branches)} |`),
  '',
  '## Functional coverage (system)',
  '',
  sysResults
    ? `${features.length} of ${FEATURES} functions have at least one scenario (${pct(features.length, FEATURES)}%): ${features.join(', ') || 'none'}. Scenarios without a valid name: ${scenarios.filter((s) => !s.scenario).length}.`
    : 'System tests were not run: no reports/system/results.json.',
  '',
];
writeFileSync(join(OUT, 'summary.md'), lines.join('\n'));
console.log(lines.join('\n'));
if (process.argv.includes('--files')) {
  for (const a of agents.filter((x) => !process.argv[3] || x.id === process.argv[3])) {
    console.log(`\n${a.id}`);
    for (const f of a.files.sort((x, y) => x.statements.covered / (x.statements.total || 1) - y.statements.covered / (y.statements.total || 1))) {
      console.log(`  ${pct(f.statements.covered, f.statements.total).toFixed(1).padStart(6)}%  ${String(f.statements.total - f.statements.covered).padStart(4)} missed  ${f.file}`);
    }
  }
}
