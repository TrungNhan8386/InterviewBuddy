// Runs the legacy node:test files (tests/*.test.mjs) under Vitest, so `npm run test:unit` executes them
// together with tests/unit/UA-*/ and one coverage report counts both (Sprint 5 plan, decision 4).
// vitest.config.mts aliases "node:test" to this file. Only the parts the legacy files use are mapped:
// test(name, [options], fn), describe/it, before/after(Each), t.after, t.test and t.mock.timers.
import { afterAll, afterEach, beforeAll, beforeEach, describe as vDescribe, onTestFinished, test as vTest, vi } from 'vitest';

function parse(args) {
  const name = typeof args[0] === 'string' ? args[0] : (args[0]?.name ?? '<anonymous>');
  const fn = args.find((a) => typeof a === 'function');
  const options = args.find((a) => a && typeof a === 'object' && typeof a !== 'function') ?? {};
  return { name, fn, options };
}

function mockTimers() {
  return {
    enable({ apis } = {}) {
      vi.useFakeTimers(apis ? { toFake: apis } : undefined);
      onTestFinished(() => vi.useRealTimers());
    },
    tick(ms = 1) {
      vi.advanceTimersByTime(ms);
    },
    runAll() {
      vi.runAllTimers();
    },
    reset() {
      vi.useRealTimers();
    },
  };
}

function context(name) {
  const t = {
    name,
    after: (fn) => onTestFinished(fn),
    mock: { timers: mockTimers(), fn: (impl) => vi.fn(impl), method: (obj, key, impl) => (impl ? vi.spyOn(obj, key).mockImplementation(impl) : vi.spyOn(obj, key)) },
    // Subtests run inline, in order, inside the parent test (that is how the legacy files use them).
    test: async (...args) => {
      const sub = parse(args);
      if (sub.options.skip || sub.options.todo) return;
      await sub.fn?.(context(`${name} > ${sub.name}`));
    },
    diagnostic: () => {},
    plan: () => {},
  };
  return t;
}

export function test(...args) {
  const { name, fn, options } = parse(args);
  const run = fn ? () => fn(context(name)) : undefined;
  if (options.skip) return vTest.skip(name, run ?? (() => {}));
  if (options.todo || !run) return vTest.todo(name);
  if (options.only) return vTest.only(name, run, options.timeout);
  return vTest(name, run, options.timeout);
}
test.skip = (name, fn) => vTest.skip(name, fn ?? (() => {}));
test.todo = (name) => vTest.todo(name);
test.only = (name, fn) => vTest.only(name, () => fn(context(name)));

export const it = test;
export function describe(...args) {
  const { name, fn } = parse(args);
  return vDescribe(name, fn);
}
export const suite = describe;
export const before = (fn) => beforeAll(fn);
export const after = (fn) => afterAll(fn);
export { beforeEach, afterEach };
export const mock = { timers: mockTimers(), fn: (impl) => vi.fn(impl), method: (obj, key, impl) => (impl ? vi.spyOn(obj, key).mockImplementation(impl) : vi.spyOn(obj, key)) };
export default test;
