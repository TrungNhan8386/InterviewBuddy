import test from 'node:test';
import assert from 'node:assert/strict';
import { createGeminiProvider } from '../lib/analysis/gemini.mjs';
import { createFeedbackProvider } from '../lib/feedback/provider.mjs';
import { context } from './feedback-fixtures.mjs';
import { validateFeedback } from '../lib/feedback/contract.mjs';
import { createPracticeProvider } from '../lib/practice/practice-provider.mjs';
import { createPlanningProvider } from '../lib/planning/provider.mjs';
import { planningInput, validatePlan } from '../lib/planning/contract.mjs';
import { createReportSummaryProvider } from '../lib/report/report-summary.mjs';
import { createInterviewerProvider } from '../lib/interview/interviewer-provider.mjs';
import { interviewerFixtures } from '../lib/interview/interviewer-fixtures.mjs';

const noNetwork = () => assert.fail('Mock must not contact Gemini');
function checkLanguage(text, language) {
  assert.equal(/[\u00c0-\u024f\u1e00-\u1eff]/u.test(text), language === 'vi', `Wrong language (${language}): ${text}`);
}

for (const language of ['vi', 'en']) {
  test(`all mock providers use ${language} and pass real response validators`, async () => {
    const env = { AI_MOCK: '1' };
    const options = { env, fetchImpl: noNetwork };
    const analysis = await createGeminiProvider(options).analyze({ cvText: 'React application experience and testing', jdText: 'React required and Docker preferred', language });
    checkLanguage(analysis.summary, language);
    checkLanguage(analysis.coaching.beforeInterview[0].advice, language);
    for (const type of ['behavioral', 'technical', 'hr']) {
      const source = { ...context, type, language };
      const feedback = validateFeedback(await createFeedbackProvider(options).generate(source), source);
      checkLanguage(feedback.strengths[0], language);
      checkLanguage(feedback.outline.sections[0].guidance, language);
      assert.equal(feedback.scores.star.applicable, type === 'behavioral');
      assert.ok(context.answer.includes(feedback.scores.content.quotes[0]));
    }
    const practice = createPracticeProvider(options);
    const groups = await practice.generate({ language, focus: [{ criterion: 'content', score: 5 }, { criterion: 'clarity', score: 6 }], askedQuestions: [] });
    assert.equal(groups.length, 2);
    assert.equal(groups[0].questions.length, 3);
    checkLanguage(groups[0].questions[0].tip, language);
    const similar = await practice.similar({ language, originalQuestion: context.question, askedQuestions: [], focus: { criterion: 'content', score: 5 } });
    checkLanguage(similar.question, language);
    const planInput = planningInput({ interviewDate: '2026-12-16', acceptGeneralPlan: true, targetPosition: 'Developer', language }, '2026-12-14', null);
    const plan = validatePlan(await createPlanningProvider(env, noNetwork).generate(planInput, {}), planInput);
    assert.equal(plan.length, 3);
    checkLanguage(plan[0].task, language);
    checkLanguage(plan[0].rationale, language);
    const summary = await createReportSummaryProvider(options).summarize({ language });
    checkLanguage(summary.text, language);
  });

  test(`45-minute mock interview completes 12 distinct main questions in ${language}`, async () => {
    const provider = createInterviewerProvider({ env: { AI_MOCK: '1' }, fetchImpl: noNetwork });
    const input = structuredClone(interviewerFixtures[0].input);
    Object.assign(input.settings, { language, durationMinutes: 45, plannedQuestions: 12 });
    input.history = [];
    for (let index = 0; index < 12; index++) {
      const decision = await provider.next(input);
      assert.equal(decision.action, 'next_topic');
      input.history.push({ kind: 'main', topic: decision.topic, question: decision.question, answer: 'I would test this with concrete inputs and explain the results.' });
    }
    assert.equal(new Set(input.history.map(turn => turn.question)).size, 12);
    assert.equal((await provider.next(input)).action, 'end');
  });
}
