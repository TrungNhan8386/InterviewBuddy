import { afterEach, test, expect, vi } from 'vitest';
import { analyzeFit, extractCvText } from '../../../lib/analysis/client';
import { RESULT_TEXT } from '../../../lib/analysis/result-text';
const input = { cv: 'React developer experience', jd: 'React developer required', language: 'en' as const };
const coaching = { beforeInterview: [], improvements: [], strengths: [] };
afterEach(() => vi.unstubAllGlobals());
test('analysis submits the chosen language and preserves valid coaching', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ fitScore: 80, coaching }));
  vi.stubGlobal('fetch', fetch);
  expect(await analyzeFit(input)).toMatchObject({ fitScore: 80 });
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual(input);
  expect(RESULT_TEXT.vi.scoreLabel(80)).toContain('80');
  expect(RESULT_TEXT.en.scoreLabel(80)).toContain('80');
});
for (const [status, code] of [[400, 'BAD_INPUT'], [429, 'RATE_LIMIT'], [502, 'INVALID_OUTPUT'], [500, 'SERVER_ERROR']] as const) {
  test(`analysis localizes HTTP ${status} errors`, async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({}, { status })));
    await expect(analyzeFit(input)).rejects.toMatchObject({ code, message: RESULT_TEXT.en.errors[code] });
  });
}
test('analysis handles bad JSON, invalid coaching and network loss', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response('broken')).mockResolvedValueOnce(Response.json({ coaching: {} })).mockRejectedValueOnce(new Error('network'));
  vi.stubGlobal('fetch', fetch);
  await expect(analyzeFit(input)).rejects.toMatchObject({ code: 'SERVER_ERROR' });
  await expect(analyzeFit(input)).rejects.toMatchObject({ code: 'INVALID_OUTPUT' });
  await expect(analyzeFit(input)).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
});
test('PDF extraction preserves metadata and distinguishes file, no-text and network errors', async () => {
  const file = new File(['pdf fixture'], 'cv.pdf', { type: 'application/pdf' });
  const body = { text: 'React experience', pages: 2, truncated: false, originalChars: 16 };
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(body))
    .mockResolvedValueOnce(Response.json({ noText: true }))
    .mockResolvedValueOnce(Response.json({ error: { code: 'BAD_FILE', message: 'bad' } }, { status: 400 }))
    .mockResolvedValueOnce(new Response('broken'))
    .mockRejectedValueOnce(new Error('network'));
  vi.stubGlobal('fetch', fetch);
  expect(await extractCvText(file)).toEqual(body);
  for (const code of ['NO_TEXT', 'BAD_FILE', 'SERVER_ERROR', 'SERVER_ERROR']) await expect(extractCvText(file)).rejects.toMatchObject({ code });
});
