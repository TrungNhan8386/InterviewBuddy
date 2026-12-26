import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createTestDatabase } from './interview-next-db.mjs';
import { validOutput, context } from './feedback-fixtures.mjs';
import { createChatTransport } from '../lib/interview-chat/transport.mjs';
import { validateSaveAnswer } from '../lib/interview/session-contract.mjs';
import { loadFeedback } from '../lib/answer-feedback/transport.mjs';
import { createFeedbackHandlers } from '../lib/feedback/http.mjs';
import { createFeedbackService } from '../lib/feedback/service.mjs';
import { createFeedbackRepository } from '../lib/feedback/repository.mjs';
import { createFeedbackProvider } from '../lib/feedback/provider.mjs';
import { createAiCallCounter } from '../lib/ai/daily-limit.mjs';

// Production transports/handler/service plus real local PostgreSQL migrations.
// Authentication and model output are controlled fixtures; no cloud credentials.
test('SCRUM-254: edited and appended voice answers reach persisted feedback using only the confirmed answer ID', async t => {
  const store = await createTestDatabase(); t.after(() => store.db.close());
  await store.db.exec('reset role');
  for (const file of ['20261105000000_session_resume_ai_limit.sql', '20261122000000_answer_feedback.sql']) {
    await store.db.exec(await readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8'));
  }
  await store.user();
  const functions = {
    read_answer_feedback: ['p_answer_id'], claim_answer_feedback: ['p_answer_id'],
    finish_answer_feedback: ['p_answer_id', 'p_token', 'p_feedback', 'p_metadata'],
    release_answer_feedback: ['p_answer_id', 'p_token'], consume_ai_call: ['p_limit'],
  };
  const client = { rpc: async (name, args) => {
    const keys = functions[name]; assert.ok(keys, 'Unexpected RPC');
    try {
      const result = await store.db.query(`select public.${name}(${keys.map((_, i) => '$' + (i + 1)).join(',')}) as r`, keys.map(key => args[key]));
      return { data: result.rows[0].r, error: null };
    } catch (error) { return { data: null, error }; }
  } };
  let generations = 0;
  const repository = createFeedbackRepository(client);
  const service = createFeedbackService({ repository, consume: createAiCallCounter(client),
    provider: { model: 'fixture', generate: async saved => {
      generations++; assert.ok(saved.answer.includes('I also tested'));
      return validOutput('technical');
    } } });
  const handlers = createFeedbackHandlers({ authenticate: async () => ({ local: true }), makeService: () => service });
  for (const [name, durationSeconds, edit] of [
    ['UC07-01 edited transcript', 12.3, ' I also tested loading states.'],
    ['UC07-05 appended and edited transcript', 18.7, ' I also tested network errors and keyboard navigation.'],
  ]) await t.test(name, async () => {
    const sessionId = await store.session({ type: 'technical', language: 'en' });
    const questionId = randomUUID(); const content = context.answer + edit;
    await store.db.query('insert into public.questions(id,session_id,position,content) values($1,$2,1,$3)', [questionId, sessionId, 'How did you validate a React form?']);
    const transport = createChatTransport({ fetchImpl: async (_url, options) => {
      const validated = validateSaveAnswer(JSON.parse(options.body));
      assert.equal(validated.ok, true); const value = validated.value;
      const saved = await store.db.query('select public.save_interview_answer($1,$2,$3,$4,$5) as r', [sessionId, value.questionId, value.content, value.inputMode, value.durationSeconds]);
      assert.equal(saved.rows[0].r.error, undefined);
      return Response.json(saved.rows[0].r, { status: 201 });
    } });
    const answerId = await transport.saveAnswer(sessionId, questionId, content, { inputMode: 'voice', durationSeconds });
    const row = (await store.db.query('select content,input_mode,duration_seconds from public.answers where id=$1', [answerId])).rows[0];
    assert.equal(row.content, content); assert.equal(row.input_mode, 'voice');
    assert.equal(Number(row.duration_seconds), durationSeconds);
    const methods = [];
    const fetchImpl = async (url, options) => {
      methods.push(options.method);
      if (options.method === 'POST') assert.deepEqual(JSON.parse(options.body), { answerId });
      else assert.equal(new URL(url, 'http://local').search, '?answerId=' + answerId);
      return handlers[options.method](new Request('http://local' + url, options));
    };
    const before = generations;
    const result = await loadFeedback(answerId, { fetchImpl });
    assert.equal(result.answerId, answerId); assert.equal(result.overall, 6.7);
    assert.deepEqual(methods, ['GET', 'POST']); assert.equal(generations, before + 1);
    assert.equal((await repository.read(answerId)).feedback.answerId, answerId);
    methods.length = 0;
    assert.equal((await loadFeedback(answerId, { fetchImpl })).feedbackId, result.feedbackId);
    assert.deepEqual(methods, ['GET']); assert.equal(generations, before + 1);
    // The historical UI payload caused BAD_INPUT. Do not weaken the API's
    // answerId-only contract to hide this regression.
    const legacy = await handlers.POST(new Request('http://local/api/evaluate-answer', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId, answerId }),
    }));
    assert.equal(legacy.status, 400); assert.equal((await legacy.json()).error.code, 'BAD_INPUT');
    assert.equal(generations, before + 1);
  });
  assert.equal(Number((await store.db.query('select sum(calls) as n from public.ai_usage_daily')).rows[0].n), 2);
  for (const attemptTimeoutMs of [undefined, 100]) {
  const expectedCalls = attemptTimeoutMs === undefined ? 1 : 2;
  await t.test(`SCRUM-262: ${attemptTimeoutMs === undefined ? 'default total timeout' : 'explicit attempt timeouts'} persists exactly ${expectedCalls} quota consumption(s)`, async () => {
    const sessionId = await store.session({ type: 'technical', language: 'en' });
    const questionId = randomUUID();
    await store.db.query('insert into public.questions(id,session_id,position,content) values($1,$2,1,$3)', [questionId, sessionId, 'How would you validate your form?']);
    const answerId = await store.answer(questionId, context.answer); let providerCalls = 0;
    const usage = async () => Number((await store.db.query('select sum(calls) as n from public.ai_usage_daily')).rows[0].n);
    const before = await usage();
    const provider = createFeedbackProvider({ env: { GEMINI_API_KEY: 'local-fixture', GEMINI_MODEL: 'test-model' },
      fetchImpl: async (_url, { signal }) => {
        providerCalls++;
        return new Promise((resolve, reject) => {
          const guard = setTimeout(() => reject(new Error('Provider was not aborted')), 2500);
          signal.addEventListener('abort', () => { clearTimeout(guard); reject(signal.reason); }, { once: true });
        });
      } });
    const timing = [];
    const timeoutService = createFeedbackService({ repository, provider, consume: createAiCallCounter(client), timeoutMs: 1000, attemptTimeoutMs });
    const timeoutHandlers = createFeedbackHandlers({ authenticate: async () => ({ local: true }), makeService: () => timeoutService,
      observeTiming: event => timing.push(event) });
    const response = await timeoutHandlers.POST(new Request('http://local/api/evaluate-answer', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answerId }),
    }));
    assert.equal(response.status, 504); assert.equal((await response.json()).error.code, 'AI_TIMEOUT');
    assert.equal(providerCalls, expectedCalls); assert.equal(await usage() - before, expectedCalls);
    assert.deepEqual(timing.filter(e => e.stage === 'attempt_failed').map(e => [e.attempt, e.code]),
      Array.from({ length: expectedCalls }, (_, index) => [index + 1, 'AI_TIMEOUT']));
    assert.deepEqual(await repository.read(answerId), { feedback: null, state: 'failed' });
    assert.equal((await repository.claim(answerId)).kind, 'claimed', 'Timeout releases the claim for manual retry');
  });
  }
});
