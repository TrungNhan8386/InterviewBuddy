import { test, expect } from 'vitest';
import { createInterviewerProvider } from '../../../lib/interview/interviewer-provider.mjs';
import { interviewerFixtures } from '../../../lib/interview/interviewer-fixtures.mjs';
const input = interviewerFixtures[0].input;

test('interviewer shared mock preserves deterministic JSON output', async () => {
  const provider = createInterviewerProvider({ env: { AI_MOCK: '1' } });
  expect(await provider.next(input)).toEqual(await provider.next(input));
});
test('shared mock maps a provider 429 through the real interviewer', async () => {
  const provider = createInterviewerProvider({ env: { AI_MOCK: '1', AI_MOCK_SCENARIO: 'rate_limit' } });
  await expect(provider.next(input)).rejects.toMatchObject({ code: 'AI_RATE_LIMITED' });
});
