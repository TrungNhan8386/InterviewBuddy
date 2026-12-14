import { beforeEach, test, expect, vi } from 'vitest';
import { MOCK_ANALYZE_FIT } from '../../../lib/analysis/mock';
type Query = { insert(value: unknown): Query; select(): Query; order(): Query; limit(): Query; single(): Promise<unknown>; maybeSingle(): Promise<unknown> };
const state = vi.hoisted(() => ({ result: { data: null, error: null } as { data: Record<string, unknown> | null; error: { message: string } | null }, insert: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ from: () => {
  const query: Query = { insert: (value: unknown) => { state.insert(value); return query; }, select: () => query, order: () => query, limit: () => query,
    single: async () => state.result, maybeSingle: async () => state.result };
  return query;
} }) }));
import { saveFitAnalysis, getLatestFitAnalysis } from '../../../lib/analysis/storage';
beforeEach(() => { state.result = { data: null, error: null }; state.insert.mockClear(); });
test('reading an old analysis reconstructs coaching and preserves skill evidence', async () => {
  expect(await getLatestFitAnalysis()).toBeNull();
  state.result.data = { id: 'analysis', created_at: '2026-12-01', language: 'en', result: { matched: [{ skill: 'React', evidence: 'Built React forms' }], missing: [{ skill: 'Docker', note: 'Learn containers' }] } };
  const saved = await getLatestFitAnalysis();
  expect(saved?.result.coaching.strengths[0].advice).toBe('Built React forms');
  expect(saved?.result.coaching.beforeInterview[0].advice).toBe('Learn containers');
});
test('saving rounds score, stores source data and handles failed acknowledgements', async () => {
  state.result.data = { id: 'saved' };
  const result = { ...MOCK_ANALYZE_FIT, fitScore: 75.5 };
  expect(await saveFitAnalysis({ cv: 'cv', jd: 'jd', cvFileName: 'cv.pdf', language: 'en', result })).toBe('saved');
  expect(state.insert).toHaveBeenCalledWith(expect.objectContaining({ fit_score: 76, cv_text: 'cv', jd_text: 'jd' }));
  state.result = { data: null, error: { message: 'write failed' } };
  await expect(saveFitAnalysis({ cv: 'cv', jd: 'jd', cvFileName: null, language: 'en', result })).rejects.toThrow('write failed');
  await expect(getLatestFitAnalysis()).rejects.toThrow('write failed');
});
