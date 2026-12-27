import { test, expect } from 'vitest';
import { validateFeedback } from '../../../lib/feedback/contract.mjs';
import { context, validOutput } from '../../feedback-fixtures.mjs';
for (const score of [-1, 0, 1, 9, 10, 11, 2.5]) {
  test(`content score boundary ${score}`, () => {
    const output = validOutput();
    output.scores.content.score = score;
    const run = () => validateFeedback(output, context);
    if (score < 0 || score > 10 || !Number.isInteger(score)) expect(run).toThrow();
    else expect(run().scores.content.score).toBe(score);
  });
}
