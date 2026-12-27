import { test, expect } from 'vitest';
import { planningInput, validatePlan } from '../../../lib/planning/contract.mjs';
import { createPlanningProvider } from '../../../lib/planning/provider.mjs';

for (const days of [1, 2, 29, 30, 31]) {
  test(`inclusive planning horizon ${days} days`, async () => {
    const interviewDate = new Date(Date.UTC(2026, 11, days)).toISOString().slice(0, 10);
    const run = () => planningInput({ interviewDate, acceptGeneralPlan: true, targetPosition: 'Developer' }, '2026-12-01', null);
    if (days > 30) expect(run).toThrow(/PLAN_HORIZON_EXCEEDED/);
    else {
      const input = run();
      const result = await createPlanningProvider({ AI_MOCK: '1' }).generate(input, {});
      expect(validatePlan(result, input)).toHaveLength(days);
    }
  });
}
