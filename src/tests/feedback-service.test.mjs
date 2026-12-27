import test from 'node:test';
import assert from 'node:assert/strict';
import { answerId, context, validOutput } from './feedback-fixtures.mjs';
import { FeedbackError } from '../lib/feedback/contract.mjs';
import { AiLimitError } from '../lib/ai/daily-limit.mjs';

function setup({ generate = async () => validOutput(), claim, finish, consume = async () => {} } = {}) {
  const effects = { calls: 0, consumed: 0, saved: 0, released: 0, signals: [] };
  const repository = {
    claim: claim ?? (async () => ({ kind: 'claimed', token: answerId, context })),
    finish: finish ?? (async (_id, _token, feedback) => { effects.saved++; return { feedback: { id: answerId, answerId, ...feedback } }; }),
    release: async () => { effects.released++; },
    read: async () => ({ feedback: null }),
  };
  const provider = { model: 'test-model', generate: async (...args) => {
    effects.calls++; effects.signals.push(args[1].signal); return generate(...args);
  } };
  return { effects, repository, provider, consume: async () => { effects.consumed++; return consume(); } };
}

test('evaluation repairs invalid evidence once and counts both calls under separate attempt signals', async () => {
  const { createFeedbackService } = await import('../lib/feedback/service.mjs');
  let attempt = 0;
  const state = setup({ generate: async (_ctx, options) => {
    if (++attempt === 1) { const bad = validOutput(); bad.scores.content.quotes = ['invented']; return bad; }
    assert.equal(options.repairReason, 'INVALID_OUTPUT'); return validOutput();
  } });
  const result = await createFeedbackService(state).evaluate({ answerId });
  assert.equal(result.feedback.overallScore, 6.5);
  assert.equal(state.effects.calls, 2); assert.equal(state.effects.consumed, 2);
  assert.equal(state.effects.saved, 1); assert.equal(state.effects.released, 0);
  assert.notEqual(state.effects.signals[0], state.effects.signals[1]);
});

test('persistent invalid output releases the reservation and never saves a score', async () => {
  const { createFeedbackService } = await import('../lib/feedback/service.mjs');
  const state = setup({ generate: async () => ({ scores: {} }) });
  await assert.rejects(createFeedbackService(state).evaluate({ answerId }), { code: 'INVALID_OUTPUT' });
  assert.equal(state.effects.calls, 2); assert.equal(state.effects.saved, 0); assert.equal(state.effects.released, 1);
});

test('cache replay and busy reservations never consume AI quota', async () => {
  const { createFeedbackService } = await import('../lib/feedback/service.mjs');
  const cached = setup({ claim: async () => ({ kind: 'ready', response: { feedback: { id: answerId }, alreadySaved: true } }) });
  assert.equal((await createFeedbackService(cached).evaluate({ answerId })).alreadySaved, true);
  assert.equal(cached.effects.calls, 0); assert.equal(cached.effects.consumed, 0);
  const busy = setup({ claim: async () => ({ kind: 'busy' }) });
  await assert.rejects(createFeedbackService(busy).evaluate({ answerId }), { code: 'GENERATION_IN_PROGRESS' });
  assert.equal(busy.effects.consumed, 0);
});

test('quota, safety and configuration do not cause blind retries', async () => {
  const { createFeedbackService } = await import('../lib/feedback/service.mjs');
  for (const code of ['AI_CONTENT_BLOCKED', 'AI_CONFIGURATION_ERROR', 'AI_NOT_CONFIGURED', 'AI_RATE_LIMITED']) {
    const state = setup({ generate: async () => { throw new FeedbackError(code); } });
    await assert.rejects(createFeedbackService(state).evaluate({ answerId }), { code });
    assert.equal(state.effects.calls, 1); assert.equal(state.effects.released, 1);
  }
  const state = setup({ consume: async () => { throw new AiLimitError('AI_DAILY_LIMIT'); } });
  await assert.rejects(createFeedbackService(state).evaluate({ answerId }), { code: 'AI_DAILY_LIMIT' });
  assert.equal(state.effects.calls, 0);
});

// Keep an active guard: AbortSignal.timeout itself does not keep Node alive.
function untilAborted(signal) {
  return new Promise((resolve, reject) => {
    const guard = setTimeout(() => reject(new Error('Test provider was not aborted')), 2500);
    const abort = () => { clearTimeout(guard); reject(new FeedbackError(signal.reason?.name === 'TimeoutError' ? 'AI_TIMEOUT' : 'REQUEST_CANCELLED')); };
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });
}

test('SCRUM-262: an actual first-attempt timeout retries with a fresh signal and saves once', async () => {
  const { createFeedbackService } = await import('../lib/feedback/service.mjs');
  let attempts = 0;
  const state = setup({ generate: async (_ctx, options) => {
    if (++attempts === 1) return untilAborted(options.signal);
    assert.equal(options.signal.aborted, false);
    assert.equal(options.repairReason, undefined, 'Timeout is not an evidence/schema repair');
    return validOutput();
  } });
  const result = await createFeedbackService({ ...state, timeoutMs: 1000, attemptTimeoutMs: 100 }).evaluate({ answerId });
  assert.equal(result.feedback.overallScore, 6.5);
  assert.equal(state.effects.calls, 2); assert.equal(state.effects.consumed, 2);
  assert.equal(state.effects.saved, 1); assert.equal(state.effects.released, 0);
  assert.notEqual(state.effects.signals[0], state.effects.signals[1]);
});

test('SCRUM-262: two attempt timeouts consume twice, release the claim and save no zero feedback', async () => {
  const { createFeedbackService } = await import('../lib/feedback/service.mjs');
  const state = setup({ generate: async (_ctx, { signal }) => untilAborted(signal) });
  await assert.rejects(createFeedbackService({ ...state, timeoutMs: 1000, attemptTimeoutMs: 100 }).evaluate({ answerId }), { code: 'AI_TIMEOUT' });
  assert.equal(state.effects.calls, 2); assert.equal(state.effects.consumed, 2);
  assert.equal(state.effects.saved, 0); assert.equal(state.effects.released, 1);
});

test('SCRUM-262: default deadlines allow a normal response past half the total budget without billing a retry', async () => {
  const { createFeedbackService } = await import('../lib/feedback/service.mjs');
  const state = setup({ generate: async () => {
    await new Promise(resolve => setTimeout(resolve, 650)); return validOutput();
  } });
  await createFeedbackService({ ...state, timeoutMs: 1000 }).evaluate({ answerId });
  assert.equal(state.effects.calls, 1); assert.equal(state.effects.consumed, 1);
});

test('review: a default response at 850/1000 ms succeeds with one AI call', async () => {
  const { createFeedbackService } = await import('../lib/feedback/service.mjs');
  const state = setup({ generate: async (_ctx, { signal }) => new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(new FeedbackError('AI_TIMEOUT', 504)); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(validOutput()); }, 850);
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  }) });
  const result = await createFeedbackService({ ...state, timeoutMs: 1000 }).evaluate({ answerId });
  assert.equal(result.feedback.overallScore, 6.5);
  assert.equal(state.effects.calls, 1); assert.equal(state.effects.consumed, 1);
  assert.equal(state.effects.saved, 1); assert.equal(state.effects.released, 0);
});

test('review: default total timeout does not start or bill a second attempt', async () => {
  const { createFeedbackService } = await import('../lib/feedback/service.mjs');
  const state = setup({ generate: async (_ctx, { signal }) => untilAborted(signal) });
  await assert.rejects(createFeedbackService({ ...state, timeoutMs: 1000 }).evaluate({ answerId }), { code: 'AI_TIMEOUT' });
  assert.equal(state.effects.calls, 1); assert.equal(state.effects.consumed, 1);
  assert.equal(state.effects.saved, 0); assert.equal(state.effects.released, 1);
});

test('review: unavailable retry preserves the existing repairReason', async () => {
  const { createFeedbackService } = await import('../lib/feedback/service.mjs');
  let attempts = 0;
  const state = setup({ generate: async (_ctx, { repairReason }) => {
    if (++attempts === 1) throw new FeedbackError('AI_UNAVAILABLE');
    assert.equal(repairReason, 'AI_UNAVAILABLE'); return validOutput();
  } });
  await createFeedbackService(state).evaluate({ answerId });
  assert.equal(state.effects.calls, 2); assert.equal(state.effects.consumed, 2);
  assert.equal(state.effects.saved, 1);
});

test('SCRUM-262: cancellation of a running provider never starts a retry', async () => {
  const { createFeedbackService } = await import('../lib/feedback/service.mjs');
  const controller = new AbortController();
  const state = setup({ generate: async (_ctx, { signal }) => {
    const waiting = untilAborted(signal); controller.abort(); return waiting;
  } });
  await assert.rejects(createFeedbackService({ ...state, timeoutMs: 1000, attemptTimeoutMs: 100 }).evaluate({ answerId }, { signal: controller.signal }), { code: 'REQUEST_CANCELLED' });
  assert.equal(state.effects.calls, 1); assert.equal(state.effects.consumed, 1);
  assert.equal(state.effects.saved, 0); assert.equal(state.effects.released, 1);
});

test('SCRUM-262: the second attempt must pass its own quota check', async () => {
  const { createFeedbackService } = await import('../lib/feedback/service.mjs');
  let quotaChecks = 0;
  const state = setup({ generate: async (_ctx, { signal }) => untilAborted(signal),
    consume: async () => { if (++quotaChecks === 2) throw new AiLimitError('AI_DAILY_LIMIT'); } });
  await assert.rejects(createFeedbackService({ ...state, timeoutMs: 1000, attemptTimeoutMs: 100 }).evaluate({ answerId }), { code: 'AI_DAILY_LIMIT' });
  assert.equal(state.effects.calls, 1); assert.equal(state.effects.consumed, 2);
  assert.equal(state.effects.saved, 0); assert.equal(state.effects.released, 1);
});

test('SCRUM-262: an exhausted total budget prevents another provider call after a slow quota check', async () => {
  const { createFeedbackService } = await import('../lib/feedback/service.mjs');
  let quotaChecks = 0;
  const state = setup({ generate: async (_ctx, { signal }) => untilAborted(signal),
    consume: async () => { if (++quotaChecks === 2) await new Promise(resolve => setTimeout(resolve, 1050)); } });
  await assert.rejects(createFeedbackService({ ...state, timeoutMs: 1000, attemptTimeoutMs: 100 }).evaluate({ answerId }), { code: 'AI_TIMEOUT' });
  assert.equal(state.effects.calls, 1); assert.equal(state.effects.consumed, 2);
  assert.equal(state.effects.saved, 0); assert.equal(state.effects.released, 1);
});

test('SCRUM-262: a provider returning a result after its attempt deadline cannot save that result', async () => {
  const { createFeedbackService } = await import('../lib/feedback/service.mjs');
  let calls = 0;
  const state = setup({ generate: async (_ctx, { signal }) => {
    if (++calls === 1) { await untilAborted(signal).catch(() => {}); return validOutput(); }
    return validOutput();
  } });
  await createFeedbackService({ ...state, timeoutMs: 1000, attemptTimeoutMs: 100 }).evaluate({ answerId });
  assert.equal(state.effects.calls, 2); assert.equal(state.effects.saved, 1);
});

test('invalid attempt timeout fails before quota/provider calls, but cached feedback is still readable', async () => {
  const { createFeedbackService } = await import('../lib/feedback/service.mjs');
  for (const attemptTimeoutMs of [NaN, 0, 99, 1000, 2000]) {
    const state = setup();
    await assert.rejects(createFeedbackService({ ...state, timeoutMs: 1000, attemptTimeoutMs }).evaluate({ answerId }), { code: 'AI_CONFIGURATION_ERROR' });
    assert.equal(state.effects.calls, 0); assert.equal(state.effects.consumed, 0);
    assert.equal(state.effects.released, 1);
  }
  const state = setup({ claim: async () => ({ kind: 'ready', response: { feedback: { id: answerId }, alreadySaved: true } }) });
  const result = await createFeedbackService({ ...state, attemptTimeoutMs: NaN }).evaluate({ answerId });
  assert.equal(result.alreadySaved, true); assert.equal(state.effects.calls, 0);
});

test('an uncertain persistence acknowledgement keeps the lease; saved feedback is not regenerated immediately', async () => {
  const { createFeedbackService } = await import('../lib/feedback/service.mjs');
  const state = setup({ finish: async () => { throw new FeedbackError('SERVER_ERROR', 500); } });
  await assert.rejects(createFeedbackService(state).evaluate({ answerId }), { code: 'SERVER_ERROR' });
  assert.equal(state.effects.released, 0);
});

test('invalid request and cancelled request cannot start generation', async () => {
  const { createFeedbackService } = await import('../lib/feedback/service.mjs');
  const state = setup(); const service = createFeedbackService(state);
  await assert.rejects(service.evaluate({ answerId, answer: 'forged' }), { code: 'BAD_INPUT' });
  await assert.rejects(service.evaluate({ answerId }, { signal: AbortSignal.abort() }), { code: 'REQUEST_CANCELLED' });
  assert.equal(state.effects.calls, 0);
});

test('reading and replaying saved feedback remain available when AI timeout configuration is invalid', async () => {
  const { createFeedbackService } = await import('../lib/feedback/service.mjs');
  const state = setup({ claim: async () => ({ kind: 'ready', response: { feedback: { id: answerId }, alreadySaved: true } }) });
  const service = createFeedbackService({ ...state, timeoutMs: NaN });
  assert.equal((await service.read({ answerId })).feedback, null);
  assert.equal((await service.evaluate({ answerId })).feedback.id, answerId);
  assert.equal(state.effects.calls, 0);
});
