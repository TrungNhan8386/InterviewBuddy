import { afterEach, test, expect, vi } from 'vitest';
import { loadPlan, generatePlan, saveTaskCompleted, loadReplanStatus, replanPlan } from '../../../lib/practice-plan/client';
import { savedPlanPayload } from '../../planning-fixtures.mjs';
const payload = () => ({ plan: { ...savedPlanPayload(), id: '00000000-0000-4000-8000-000000000001', createdAt: '2026-11-25T00:00:00Z' } });
afterEach(() => vi.unstubAllGlobals());
test('saved plan loads, generates, saves completion and replans through correct endpoints', async () => {
  const body = payload();
  const fetch = vi.fn().mockImplementation(async () => Response.json(body));
  vi.stubGlobal('fetch', fetch);
  const plan = await loadPlan();
  expect(plan?.tasks).toHaveLength(2);
  await generatePlan({ interviewDate: body.plan.interviewDate, general: { targetPosition: 'Developer' } });
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({ acceptGeneralPlan: true });
  await saveTaskCompleted(plan!.tasks[0].id, true);
  expect(fetch.mock.calls[2][1].method).toBe('PATCH');
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ completed: true });
  await replanPlan();
  expect(fetch.mock.calls[3][0]).toBe('/api/practice-plan/replan');
});
test('status reads filter unknown reasons and retain known reasons', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ replan: { needed: true, reasons: ['scores_changed', 'invalid'] } })));
  expect(await loadReplanStatus()).toEqual({ needed: true, reasons: ['scores_changed'] });
});
test('uncertain PATCH reads stored state before reporting the error', async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new Error('response lost')).mockResolvedValueOnce(Response.json(payload()));
  vi.stubGlobal('fetch', fetch);
  await expect(saveTaskCompleted('00000000-0000-4000-8000-000000000001:2026-11-25', true)).rejects.toMatchObject({ code: 'NETWORK', saved: { tasks: expect.any(Array) } });
  expect(fetch).toHaveBeenCalledTimes(2);
});
test('client reports invalid payloads, missing plans and known server errors', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ plan: null }))
    .mockResolvedValueOnce(new Response('broken'))
    .mockResolvedValueOnce(Response.json({ plan: null }))
    .mockResolvedValueOnce(Response.json({ error: { code: 'PLAN_DAILY_LIMIT' } }, { status: 429 }));
  vi.stubGlobal('fetch', fetch);
  expect(await loadPlan()).toBeNull();
  await expect(loadPlan()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  await expect(generatePlan({ interviewDate: '2026-11-26' })).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  await expect(loadPlan()).rejects.toMatchObject({ code: 'PLAN_DAILY_LIMIT' });
  await expect(saveTaskCompleted('invalid', true)).rejects.toMatchObject({ code: 'BAD_INPUT' });
});
