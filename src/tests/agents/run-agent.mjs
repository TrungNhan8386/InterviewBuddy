import { readFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export function selectAgentTests(registry, id) {
  const agent = registry.agents.find(item => item.id === id);
  if (!agent) throw new Error(`Unknown agent: ${id}`);
  return [...agent.legacyTests, agent.testDir];
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const registry = JSON.parse(readFileSync(join(root, 'tests/agents/registry.json'), 'utf8'));
  const id = process.argv[2];
  if (id === '--list') {
    for (const agent of registry.agents) console.log(`${agent.id} ${agent.name} (${agent.owner})`);
  } else {
    try {
      const paths = selectAgentTests(registry, id);
      for (const path of paths) if (!existsSync(join(root, path))) throw new Error(`Missing test path: ${path}`);
      const output = `reports/unit/agents/${id}`;
      mkdirSync(join(root, output), { recursive: true });
      // A failed startup must not leave an earlier run's passing result behind.
      const metadata = join(root, 'reports/unit/agents', `${id}.json`);
      for (const file of [metadata, join(root, output, 'results.json'), join(root, output, 'junit.xml')]) rmSync(file, { force: true });
      const startedAt = new Date().toISOString();
      const result = spawnSync(process.execPath, [join(root, 'node_modules/vitest/vitest.mjs'), 'run', ...paths,
        '--coverage', `--coverage.reportsDirectory=${output}/coverage`,
        `--outputFile.json=${output}/results.json`, `--outputFile.junit=${output}/junit.xml`], { cwd: root, stdio: 'inherit' });
      const exitCode = result.status ?? 1;
      writeFileSync(metadata, JSON.stringify({ agentId: id, startedAt, finishedAt: new Date().toISOString(), exitCode }, null, 2));
      if (result.error) throw result.error;
      process.exitCode = exitCode;
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
