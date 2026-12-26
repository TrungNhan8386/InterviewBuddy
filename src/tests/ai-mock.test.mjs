import test from 'node:test';
import assert from 'node:assert/strict';
import { aiApiKey, createAiTransport } from '../lib/ai/mock.mjs';
import { createFeedbackProvider } from '../lib/feedback/provider.mjs';
import { context } from './feedback-fixtures.mjs';
import { createInterviewerProvider } from '../lib/interview/interviewer-provider.mjs';
import { interviewerFixtures } from '../lib/interview/interviewer-fixtures.mjs';

test('review: Vercel production refuses enabled AI mock in transport and API key selection', () => {
  const env = { AI_MOCK: '1', VERCEL_ENV: 'production' };
  assert.throws(() => createAiTransport(env, () => assert.fail('network')), /production/i);
  assert.throws(() => aiApiKey(env), /production/i);
});

test('review: production keeps real transport when mock is off; preview and local allow mock', () => {
  const real = () => assert.fail('network');
  const env = { AI_MOCK: '0', VERCEL_ENV: 'production', GEMINI_API_KEY: 'configured-test-value' };
  assert.equal(createAiTransport(env, real), real);
  assert.equal(aiApiKey(env), 'configured-test-value');
  for (const config of [{ AI_MOCK: '1', VERCEL_ENV: 'preview' }, { AI_MOCK: '1', NODE_ENV: 'production' }]) {
    assert.notEqual(createAiTransport(config, real), real);
    assert.equal(aiApiKey(config), 'ai-mock-test-key');
  }
});

test('real feedback provider works with AI_MOCK and no Gemini key', async () => {
  const provider = createFeedbackProvider({ env: { AI_MOCK: '1' }, fetchImpl: () => { throw new Error('Network'); } });
  const value = await provider.generate(context);
  assert.equal(value.scores.content.score, 8);
});

test('mock mode never sends a Gemini request to the network', async () => {
  let calls = 0;
  const real = async () => { calls++; throw new Error('Network called'); };
  const transport = createAiTransport({ AI_MOCK: '1', AI_MOCK_SCENARIO: 'rate_limit' }, real);
  const response = await transport('https://generativelanguage.googleapis.com/v1beta/models/test:generateContent', { body: '{}' });
  assert.equal(response.status, 429);
  assert.equal(calls, 0);
  assert.equal(createAiTransport({}, real), real);
});

for (const [scenario, code] of [['rate_limit', 'AI_RATE_LIMITED'], ['unavailable', 'AI_UNAVAILABLE'], ['blocked', 'AI_CONTENT_BLOCKED'], ['invalid_output', 'INVALID_OUTPUT']]) {
  test(`feedback mock scenario ${scenario} uses real provider error mapping`, async () => {
    const provider = createFeedbackProvider({ env: { AI_MOCK: '1', AI_MOCK_SCENARIO: scenario } });
    await assert.rejects(provider.generate(context), { code });
  });
}
test('timeout fixture stops when its caller aborts', async () => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10);
  try {
    const fetch = createAiTransport({ AI_MOCK: '1', AI_MOCK_SCENARIO: 'timeout' }, () => assert.fail('network'));
    await assert.rejects(fetch('https://generativelanguage.googleapis.com/test', { signal: controller.signal }), { name: 'AbortError' });
  } finally { clearTimeout(timer); }
});
test('streamed mock passes the real interviewer stream parser', async () => {
  const provider = createInterviewerProvider({ env: { AI_MOCK: '1' } });
  const frames = [];
  for await (const frame of provider.stream(interviewerFixtures[0].input)) frames.push(frame);
  assert.ok(frames.some(frame => frame.type === 'decision'));
});
test('mock rejects unknown scenarios and other hosts', async () => {
  assert.throws(() => createAiTransport({ AI_MOCK: '1', AI_MOCK_SCENARIO: 'unknown' }, fetch), /Unknown/);
  const mock = createAiTransport({ AI_MOCK: '1' }, () => assert.fail('network'));
  await assert.rejects(mock('https://example.com'), /external URL/);
});

for (const [scenario, code] of [['blocked', 'AI_CONTENT_BLOCKED'], ['invalid_output', 'INVALID_OUTPUT'], ['rate_limit', 'AI_RATE_LIMITED'], ['unavailable', 'AI_UNAVAILABLE']]) {
  test(`streamed ${scenario} matches JSON provider error semantics`, async () => {
    const provider = createInterviewerProvider({ env: { AI_MOCK: '1', AI_MOCK_SCENARIO: scenario } });
    await assert.rejects(async () => {
      for await (const frame of provider.stream(interviewerFixtures[0].input)) assert.notEqual(frame.type, 'decision');
    }, { code });
  });
}
