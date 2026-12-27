import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectAgentTests } from './agents/run-agent.mjs';
import { spawnSync } from 'node:child_process';

test('runner selects legacy and agent tests, rejects unknown IDs', () => {
  const registry = JSON.parse(readFileSync('tests/agents/registry.json', 'utf8'));
  const selected = selectAgentTests(registry, 'UA-07');
  assert.ok(selected.includes('tests/feedback-service.test.mjs'));
  assert.ok(selected.includes('tests/unit/UA-07'));
  assert.throws(() => selectAgentTests(registry, 'UA-99'), /Unknown agent/);
});

test('CLI lists all eight agents and fails for an unknown ID', () => {
  const list = spawnSync(process.execPath, ['tests/agents/run-agent.mjs', '--list'], { encoding: 'utf8' });
  assert.equal(list.status, 0);
  assert.equal(list.stdout.trim().split(/\r?\n/u).length, 8);
  const unknown = spawnSync(process.execPath, ['tests/agents/run-agent.mjs', 'UA-99'], { encoding: 'utf8' });
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /Unknown agent/);
});
