import { test, expect } from 'vitest';
import { normalizeFitInput } from '../../../lib/analysis/analysis-fit.mjs';
import { createGeminiProvider } from '../../../lib/analysis/gemini.mjs';

for (const length of [29, 30, 31, 2999, 3000, 3001]) {
  test(`JD boundary ${length} characters`, () => {
    const run = () => normalizeFitInput({ cv: 'x'.repeat(50), jd: 'x'.repeat(length) });
    if (length < 30 || length > 3000) expect(run).toThrow();
    else expect(run().jdText).toHaveLength(length);
  });
}
for (const length of [29, 30, 31, 49999, 50000, 50001]) {
  test(`CV boundary ${length} characters`, () => {
    const run = () => normalizeFitInput({ cv: 'x'.repeat(length), jd: 'x'.repeat(50) });
    if (length < 30 || length > 50000) expect(run).toThrow();
    else expect(run().cvText).toHaveLength(length);
  });
}
test('analysis provider uses shared mock without credentials', async () => {
  const provider = createGeminiProvider({ env: { AI_MOCK: '1' } });
  const result = await provider.analyze({ cvText: 'React projects and Git experience', jdText: 'React required and Docker preferred', language: 'en' });
  expect(result.requirements).toHaveLength(2);
});
