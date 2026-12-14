import { beforeEach, test, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
const state = vi.hoisted(() => ({ auth: true, read: vi.fn(), generate: vi.fn(), similar: vi.fn(), start: vi.fn() }));
vi.mock('@/lib/interview/http', () => ({ isSupabaseConfigured: true, getSignedInClient: async () => state.auth ? { supabase: {} } : null }));
vi.mock('@/lib/practice/practice-service.mjs', async importOriginal => ({ ...await importOriginal<typeof import('../../../lib/practice/practice-service.mjs')>(), createPracticeRepository: () => ({ start: state.start }), createPracticeService: () => state }));
import * as generate from '../../../app/api/practice/generate/route';
import * as similar from '../../../app/api/practice/similar/route';
import * as start from '../../../app/api/practice/start/route';
const id = '00000000-0000-4000-8000-000000000001';
const req = (path: string, body?: unknown) => new NextRequest(`http://localhost/api/practice/${path}`, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
beforeEach(() => { state.auth = true; vi.clearAllMocks(); });
test('practice routes require sign-in before using submitted IDs', async () => {
  state.auth = false;
  for (const handler of [generate.POST, similar.POST, start.POST]) expect((await handler(req('test', {}))).status).toBe(401);
  expect(state.generate).not.toHaveBeenCalled();
});
test('practice generation reads saved results and reports fresh versus replay status', async () => {
  state.read.mockResolvedValue({ questions: [] });
  expect((await generate.GET(req(`generate?sessionId=${id}`))).status).toBe(200);
  state.generate.mockResolvedValueOnce({ alreadySaved: false }).mockResolvedValueOnce({ alreadySaved: true });
  expect((await generate.POST(req('generate', { sessionId: id }))).status).toBe(201);
  expect((await generate.POST(req('generate', { sessionId: id }))).status).toBe(200);
});
test('practice start and similar preserve created versus resumed semantics', async () => {
  state.start.mockResolvedValue({ resumed: false, sessionId: id });
  state.similar.mockResolvedValue({ resumed: true, sessionId: id });
  expect((await start.POST(req('start', { practiceQuestionId: id }))).status).toBe(201);
  expect((await similar.POST(req('similar', { answerId: id }))).status).toBe(200);
});
test('invalid bodies and unknown IDs are rejected without generation', async () => {
  for (const handler of [generate.POST, similar.POST, start.POST]) expect((await handler(req('test', { invalid: true }))).status).toBe(400);
  expect((await generate.GET(req('generate?sessionId=bad'))).status).toBe(404);
  expect((await similar.POST(req('similar', { answerId: 'bad' }))).status).toBe(404);
  expect((await start.POST(req('start', { practiceQuestionId: 'bad' }))).status).toBe(404);
  expect(state.generate).not.toHaveBeenCalled();
});
