// System test code coverage (SCRUM-288). Owner: Tài.
//
// How it works (V8 coverage, no build changes, works with Turbopack):
//   - Browser: cypress/support/coverage.ts turns on V8 precise coverage in Chrome/Electron through
//     the DevTools protocol and, after each spec, sends the coverage of the app's scripts here
//     (task "coverage:client").
//   - Server: scripts/run-system-tests.mjs starts `next dev` with NODE_V8_COVERAGE, and at the end of
//     the run this file asks the server to write its coverage (POST /api/test-coverage).
//   - after:run: both are mapped back to the source files through the source maps and written by
//     monocart-coverage-reports as Istanbul reports in reports/system/coverage/:
//       coverage-summary.json (read by scripts/build-report.mjs), coverage-final.json, index.html.
//
// Scope: app/, components/, lib/ and proxy.ts (see inScope in ./source-maps.mjs). Files that no test
// loaded are added with 0 % so the percentage is not inflated.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flatten, inlineMap, inScope, normalizeSourcePath, sourceMappingUrl } from './source-maps.mjs';

const OUT = 'reports/system/coverage';

export function coverageEnabled(env = process.env) {
  return env.SYSTEM_TEST_COVERAGE === '1';
}

/** Reads a script (http(s) or file URL) and its source map; results are cached per URL. */
function createLoader(baseUrl) {
  const cache = new Map();

  async function readText(url) {
    if (url.startsWith('file:')) return readFileSync(fileURLToPath(url), 'utf8');
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`${res.status} for ${url}`);
    return res.text();
  }

  async function load(url) {
    if (cache.has(url)) return cache.get(url);
    const promise = (async () => {
      const source = await readText(url);
      const ref = sourceMappingUrl(source);
      let sourceMap = null;
      if (ref) {
        try {
          sourceMap = inlineMap(ref) ?? JSON.parse(await readText(new URL(ref, url).href));
        } catch {
          sourceMap = null;
        }
      }
      return { source, sourceMap: sourceMap ? flatten(sourceMap) : null };
    })().catch(() => null);
    cache.set(url, promise);
    return promise;
  }

  return { load, baseUrl };
}

/** Keeps only the scripts that can contain our code: Next chunks served by the app, or built on disk. */
function isAppScript(url, origin) {
  if (url.startsWith('file:')) return /\/\.next\//.test(url.replace(/\\/g, '/')) && !/node_modules/.test(url);
  return url.startsWith(origin) && url.includes('/_next/') && url.endsWith('.js');
}

/** True when at least one source of the map is ours, so chunks of node_modules only are skipped early. */
const mapHasOurCode = (map) => (map?.sources ?? []).some((s) => inScope(s));

export function coverageTasks({ baseUrl, env = process.env }) {
  const origin = new URL(baseUrl).origin;
  const loader = createLoader(baseUrl);
  const entries = [];
  const serverDir = env.SYSTEM_TEST_V8_DIR ? resolve(env.SYSTEM_TEST_V8_DIR) : null;

  async function addEntries(list) {
    for (const item of list) {
      if (!item?.url || !isAppScript(item.url, origin)) continue;
      const loaded = await loader.load(item.url);
      if (!loaded?.sourceMap || !mapHasOurCode(loaded.sourceMap)) continue;
      entries.push({ url: item.url, scriptId: String(item.scriptId ?? entries.length), functions: item.functions, ...loaded });
    }
  }

  // Asks the dev server (started with NODE_V8_COVERAGE) to write its coverage files now.
  async function flushServer() {
    if (!serverDir) return false;
    try {
      const res = await fetch(`${origin}/api/test-coverage`, { method: 'POST', signal: AbortSignal.timeout(30_000) });
      return res.ok;
    } catch {
      return false;
    }
  }

  async function addServerEntries() {
    if (!serverDir || !existsSync(serverDir)) return 0;
    let count = 0;
    for (const file of readdirSync(serverDir).filter((f) => f.endsWith('.json'))) {
      let data;
      try {
        data = JSON.parse(readFileSync(join(serverDir, file), 'utf8'));
      } catch {
        continue;
      }
      const before = entries.length;
      await addEntries((data.result ?? []).filter((r) => r.url?.startsWith('file:')));
      count += entries.length - before;
    }
    return count;
  }

  /** Writes reports/system/coverage/*. Never throws: a coverage problem must not fail the test run. */
  async function generate() {
    rmSync(OUT, { recursive: true, force: true });
    mkdirSync(OUT, { recursive: true });
    const clientCount = entries.length;
    const flushed = await flushServer();
    const serverCount = await addServerEntries();
    console.log(`[coverage] ${clientCount} browser script(s), ${serverCount} server script(s)${serverDir && !flushed ? ' (the server did not write coverage: start it with npm run test:system so it runs with NODE_V8_COVERAGE)' : ''}`);
    if (!entries.length) {
      writeFileSync(join(OUT, 'NOT-MEASURED.txt'), 'No coverage was collected. Run npm run test:system in Chrome or Electron.\n');
      return null;
    }
    let MCR;
    try {
      MCR = (await import('monocart-coverage-reports')).default;
    } catch {
      console.warn('[coverage] monocart-coverage-reports is not installed: run npm install.');
      return null;
    }
    const ts = await import('typescript').then((m) => m.default ?? m).catch(() => null);
    const options = (withAll) => ({
      name: 'InterviewBuddy – system test coverage (Cypress)',
      outputDir: OUT,
      cleanCache: true,
      logging: 'error',
      reports: [['json-summary'], ['json'], ['html'], ['console-summary']],
      entryFilter: () => true,
      sourceFilter: (sourcePath) => inScope(sourcePath),
      sourcePath: (filePath) => normalizeSourcePath(filePath),
      ...(withAll && ts
        ? {
            all: {
              dir: ['./app', './components', './lib'].filter((d) => existsSync(d)),
              filter: (filePath) => inScope(filePath),
              // Untested .ts/.tsx files: TypeScript turns them into JS with a source map so they count with 0 %.
              transformer: async (entry) => {
                if (!/\.(m?tsx?)$/.test(entry.url ?? '')) return;
                const out = ts.transpileModule(entry.source, {
                  fileName: /x$/.test(entry.url) ? 'file.tsx' : 'file.ts',
                  compilerOptions: { sourceMap: true, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
                });
                entry.source = out.outputText;
                entry.sourceMap = JSON.parse(out.sourceMapText);
              },
            },
          }
        : {}),
    });
    for (const withAll of [true, false]) {
      try {
        const report = MCR(options(withAll));
        await report.add(entries);
        const results = await report.generate();
        if (!withAll) writeFileSync(join(OUT, 'NOTE.txt'), 'Untested files are NOT included: adding them failed (see the console).\n');
        return results?.summary ?? null;
      } catch (error) {
        console.warn(`[coverage] report${withAll ? ' with untested files' : ''} failed: ${error?.message ?? error}`);
      }
    }
    return null;
  }

  return {
    tasks: {
      async 'coverage:client'(list) {
        await addEntries(Array.isArray(list) ? list : []);
        return null;
      },
    },
    generate,
  };
}

