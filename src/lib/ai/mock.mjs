import { createMockFetch } from './mock-fixtures.mjs';

function mockEnabled(env) {
  const enabled = env.AI_MOCK === '1';
  if (enabled && env.VERCEL_ENV === 'production') throw new Error('AI_MOCK is not allowed in Vercel production');
  return enabled;
}

export function aiApiKey(env) {
  return mockEnabled(env) ? 'ai-mock-test-key' : env.GEMINI_API_KEY?.trim();
}

function modelResponse(url, envelope) {
  if (new URL(url).pathname.endsWith(':streamGenerateContent')) {
    return new Response(`data: ${JSON.stringify(envelope)}\n\n`, { headers: { 'Content-Type': 'text/event-stream' } });
  }
  return Response.json(envelope);
}

export function createAiTransport(env, realFetch) {
  if (!mockEnabled(env)) return realFetch;
  const scenario = env.AI_MOCK_SCENARIO || 'success';
  const supported = ['success', 'rate_limit', 'unavailable', 'invalid_output', 'blocked', 'timeout'];
  if (!supported.includes(scenario)) throw new Error('Unknown AI_MOCK_SCENARIO');
  const generated = createMockFetch(() => { throw new Error('AI mock refused an external URL'); });
  return async (url, init = {}) => {
    if (new URL(url).hostname !== 'generativelanguage.googleapis.com') throw new Error('AI mock refused an external URL');
    init.signal?.throwIfAborted();
    if (scenario === 'timeout') {
      if (!init.signal) throw new Error('Timeout scenario requires an AbortSignal');
      return new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true }));
    }
    if (scenario === 'rate_limit' || scenario === 'unavailable') {
      return Response.json({ error: { message: 'Mock provider failure' } }, { status: scenario === 'rate_limit' ? 429 : 503 });
    }
    if (scenario === 'blocked') return modelResponse(url, { promptFeedback: { blockReason: 'SAFETY' } });
    if (scenario === 'invalid_output') return modelResponse(url, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{invalid' }] } }] });
    return generated(url, init);
  };
}
