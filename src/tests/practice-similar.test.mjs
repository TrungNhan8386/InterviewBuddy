// "Practice Similar Question" on the Answer Feedback page (UC-08 AF3 / UC-10 AF7, SCRUM-261 BUG-08). No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  SIMILAR_PROMPT_VERSION, buildSimilarInput, pickWeakestOfAnswer, similarPromptText, validateSimilarOutput,
} from '../lib/practice/practice-builder.mjs';
import { PracticeAiError, buildSimilarRequest, createPracticeProvider } from '../lib/practice/practice-provider.mjs';
import { createPracticeRepository, createPracticeService } from '../lib/practice/practice-service.mjs';
import { AiLimitError } from '../lib/ai/daily-limit.mjs';
import { createTestDatabase, USER_A, USER_B } from './interview-next-db.mjs';

const SESSION_ID = '00000000-0000-4000-8000-0000000000b1';
const ANSWER_ID = '00000000-0000-4000-8000-0000000000c1';
const session = (over = {}) => ({
  id: SESSION_ID, status: 'in_progress', round_type: 'technical', difficulty: 'medium', language: 'vi',
  target_position: 'Frontend Intern', started_at: '2026-12-02T10:00:00.000Z', ended_at: null, ...over,
});
const feedback = (scores, improvements = ['Nêu ví dụ cụ thể hơn.']) => ({
  content_score: scores[0], structure_score: scores[1], clarity_score: scores[2], confidence_score: scores[3],
  overall_score: 6, improvements,
});
const answerRow = (scores = [6, null, 4, 7]) => ({
  id: ANSWER_ID, question_id: 'q1',
  questions: { id: 'q1', session_id: SESSION_ID, position: 1, kind: 'main', topic: 'React', content: 'Bạn xử lý trạng thái loading thế nào?' },
  feedbacks: scores ? [feedback(scores)] : [],
});

test('pickWeakestOfAnswer: lowest scored criterion, skips null STAR, ties in fixed order', () => {
  assert.deepEqual(pickWeakestOfAnswer(feedback([6, null, 4, 7])), { criterion: 'clarity', score: 4 });
  assert.deepEqual(pickWeakestOfAnswer(feedback([5, 5, 5, 5])), { criterion: 'content', score: 5 });
  assert.deepEqual(pickWeakestOfAnswer(feedback([8, 6, 6, 9])), { criterion: 'structure', score: 6 });
  assert.deepEqual(pickWeakestOfAnswer({ ...feedback([7, null, 7, 7]), confidence_score: '6.5' }), { criterion: 'confidence', score: 6.5 });
  assert.equal(pickWeakestOfAnswer(feedback([null, null, null, null])), null);
  assert.equal(pickWeakestOfAnswer(null), null);
});

test('similar input has no answer text, CV or JD; output is one new question', () => {
  const input = buildSimilarInput({ ...session(), jd_text: 'SECRET JD', cv_text: 'SECRET CV' },
    answerRow().questions, { criterion: 'clarity', score: 4 }, feedback([6, null, 4, 7]), ['Bạn xử lý trạng thái loading thế nào?']);
  assert.equal(input.originalQuestion, 'Bạn xử lý trạng thái loading thế nào?');
  assert.deepEqual(input.focus, { criterion: 'clarity', score: 4 });
  assert.equal(JSON.stringify(input).includes('SECRET'), false);
  assert.match(similarPromptText('en'), /in English/u);
  assert.equal(buildSimilarRequest(input).generationConfig.responseJsonSchema.required.includes('question'), true);

  assert.deepEqual(validateSimilarOutput({ question: '  Khi request bị hủy,   bạn cập nhật loading ra sao? ', tip: 'Nói thẳng ý chính.' }),
    { question: 'Khi request bị hủy, bạn cập nhật loading ra sao?', tip: 'Nói thẳng ý chính.' });
  assert.equal(validateSimilarOutput({ question: 'Bạn xử lý trạng thái LOADING thế nào?', tip: '' }, ['Bạn xử lý trạng thái loading thế nào?']), null);
  assert.equal(validateSimilarOutput({ question: 'Q?', tip: 'x', extra: 1 }), null);
  assert.equal(validateSimilarOutput({ question: 'x'.repeat(301), tip: '' }), null);
  assert.equal(validateSimilarOutput({ questions: [] }), null);
});

const fakeGemini = (value, finishReason = 'STOP') => async () => new Response(JSON.stringify(
  { candidates: [{ finishReason, content: { parts: [{ text: JSON.stringify(value) }] } }] }), { status: 200 });

test('provider.similar validates the output and rejects a repeat of the original question', async () => {
  const env = { GEMINI_API_KEY: 'test-key' };
  const input = { language: 'vi', originalQuestion: 'Bạn xử lý trạng thái loading thế nào?', askedQuestions: [] };
  const item = await createPracticeProvider({ env, fetchImpl: fakeGemini({ question: 'Bạn test trạng thái lỗi ra sao?', tip: 'Nêu bước kiểm tra.' }) }).similar(input);
  assert.equal(item.question, 'Bạn test trạng thái lỗi ra sao?');
  await assert.rejects(
    createPracticeProvider({ env, fetchImpl: fakeGemini({ question: 'Bạn xử lý trạng thái loading thế nào?', tip: '' }) }).similar(input),
    (e) => e instanceof PracticeAiError && e.code === 'INVALID_OUTPUT');
  await assert.rejects(createPracticeProvider({ env, fetchImpl: fakeGemini({}, 'SAFETY') }).similar(input), { code: 'AI_CONTENT_BLOCKED' });
  await assert.rejects(createPracticeProvider({ env: {}, fetchImpl: fakeGemini({}) }).similar(input), { code: 'AI_NOT_CONFIGURED' });
});

function memoryRepository({ answer = answerRow(), sessionRow = session() } = {}) {
  const state = { similar: null, inserts: 0, starts: [] };
  return {
    state,
    async answer(id) { return id === ANSWER_ID ? answer : null; },
    async session(id) { return id === SESSION_ID ? sessionRow : null; },
    async questions() { return [{ position: 1, content: answer?.questions?.content ?? '' }]; },
    async similarFor() { return state.similar; },
    async insertSimilar(row) { state.inserts += 1; state.similar = { ...row, id: 'pq-1' }; return state.similar; },
    async start(id, mode) { state.starts.push([id, mode]); return { sessionId: 'practice-1', resumed: state.starts.length > 1 }; },
  };
}

test('service: one AI call the first time, then the same answer reopens the saved question', async () => {
  const repository = memoryRepository();
  let calls = 0; let consumed = 0; let seen;
  const provider = { model: 'test-model', async similar(input) { calls += 1; seen = input; return { question: 'Bạn test trạng thái lỗi ra sao?', tip: null }; } };
  const service = createPracticeService({ repository, provider, consume: async () => { consumed += 1; } });

  const first = await service.similar(ANSWER_ID);
  assert.deepEqual(first, { sessionId: 'practice-1', resumed: false, practiceQuestionId: 'pq-1' });
  assert.equal(seen.focus.criterion, 'clarity');
  assert.equal(repository.state.similar.source_answer_id, ANSWER_ID);
  assert.equal(repository.state.similar.session_id, SESSION_ID);
  assert.equal(repository.state.similar.prompt_version, SIMILAR_PROMPT_VERSION);
  assert.deepEqual(repository.state.starts[0], ['pq-1', 'single']);

  const again = await service.similar(ANSWER_ID);
  assert.equal(again.resumed, true);
  assert.equal(calls, 1); assert.equal(consumed, 1); assert.equal(repository.state.inserts, 1);
});

test('service: not found, no scores and daily limit save nothing', async () => {
  const provider = { model: 'm', async similar() { throw new Error('must not be called'); } };
  const ok = async () => {};
  let service = createPracticeService({ repository: memoryRepository(), provider, consume: ok });
  await assert.rejects(service.similar('00000000-0000-4000-8000-0000000000ff'), { code: 'NOT_FOUND' });
  const noScores = memoryRepository({ answer: answerRow(null) });
  service = createPracticeService({ repository: noScores, provider, consume: ok });
  await assert.rejects(service.similar(ANSWER_ID), { code: 'NOT_ENOUGH_SCORES' });
  const limited = memoryRepository();
  service = createPracticeService({ repository: limited, provider, consume: async () => { throw new AiLimitError('AI_DAILY_LIMIT', { resetAt: '2026-12-03T00:00:00+07:00' }); } });
  await assert.rejects(service.similar(ANSWER_ID), (e) => e.code === 'AI_DAILY_LIMIT' && e.details.resetAt === '2026-12-03T00:00:00+07:00');
  assert.equal(limited.state.inserts, 0);
  const failing = memoryRepository();
  service = createPracticeService({ repository: failing, provider: { model: 'm', async similar() { throw new PracticeAiError('AI_TIMEOUT'); } }, consume: ok });
  await assert.rejects(service.similar(ANSWER_ID), { code: 'AI_TIMEOUT' });
  assert.equal(failing.state.inserts, 0);
});

test('repository.saved keeps working before the migration (no source_answer_id column)', async () => {
  const calls = [];
  const rows = [{ id: 'p1', position: 1 }];
  const fake = { from: () => ({ select: () => ({ eq: () => ({
    is: () => ({ order: async () => { calls.push('filtered'); return { data: null, error: { code: '42703' } }; } }),
    order: async () => { calls.push('all'); return { data: rows, error: null }; },
  }) }) }) };
  assert.deepEqual(await createPracticeRepository(fake).saved(SESSION_ID), rows);
  assert.deepEqual(calls, ['filtered', 'all']);
});

const MIGRATIONS = ['20261124000000_practice_questions.sql', '20261127000000_practice_session_mode.sql', '20261202000000_practice_similar.sql'];

test('SQL: a similar question is separate from the report set and owned by the same user', async (t) => {
  const state = await createTestDatabase(); t.after(() => state.db.close());
  await state.db.exec('reset role');
  for (const file of MIGRATIONS) await state.db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'));
  await state.user(USER_A);
  const sourceId = await state.session({ type: 'behavioral', language: 'en' });
  const q = (await state.db.query("insert into public.questions(session_id, position, kind, topic, content) values($1,1,'main','Teamwork','Tell me about a conflict?') returning id", [sourceId])).rows[0].id;
  const answerId = await state.answer(q, 'I talked to them.');
  const insertSet = (pos) => state.db.query(`insert into public.practice_questions(session_id, criterion, criterion_score, position, content, language)
    values($1,'clarity',5,$2,$3,'en') returning id`, [sourceId, pos, `Report question ${pos}?`]);
  const set1 = (await insertSet(1)).rows[0].id;
  await insertSet(2);
  const insertSimilar = (answer) => state.db.query(`insert into public.practice_questions(session_id, source_answer_id, criterion, criterion_score, position, content, language)
    values($1,$2,'structure',4,1,'Describe a disagreement you solved?','en') returning id`, [sourceId, answer]);
  // Position 1 again is fine for a similar question, but only one per answer.
  const similarId = (await insertSimilar(answerId)).rows[0].id;
  await assert.rejects(insertSimilar(answerId), /duplicate key/);
  // The report set still has "one set per session".
  await assert.rejects(insertSet(2), /duplicate key/);

  const rpc = async (name, args) => {
    const keys = Object.keys(args);
    try {
      const r = await state.db.query(`select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(',')}) as r`, keys.map((k) => args[k]));
      return { data: r.rows[0].r, error: null };
    } catch (error) { return { data: null, error }; }
  };
  const practice = createPracticeRepository({ rpc });
  // "Start practice session" (all) goes only through the report set.
  const all = await practice.start(set1, 'all');
  const allRow = (await state.db.query('select practice_question_ids from public.interview_sessions where id=$1', [all.sessionId])).rows[0];
  assert.equal(allRow.practice_question_ids.length, 2);
  assert.equal(allRow.practice_question_ids.includes(similarId), false);
  // The similar question opens a one-question practice linked to the original interview.
  const single = await practice.start(similarId, 'single');
  const s = (await state.db.query('select * from public.interview_sessions where id=$1', [single.sessionId])).rows[0];
  assert.equal(s.practice_mode, 'single'); assert.equal(s.practice_source_session_id, sourceId); assert.equal(s.planned_questions, 1);
  // The original interview and its answer are untouched.
  assert.equal((await state.db.query('select status from public.interview_sessions where id=$1', [sourceId])).rows[0].status, 'in_progress');
  assert.equal((await state.db.query('select content from public.answers where id=$1', [answerId])).rows[0].content, 'I talked to them.');

  // User B cannot point a similar question of their own session at A's answer.
  await state.user(USER_B);
  const otherSession = await state.session();
  await assert.rejects(state.db.query(`insert into public.practice_questions(session_id, source_answer_id, criterion, position, content, language)
    values($1,$2,'content',1,'Q?','vi')`, [otherSession, answerId]), /row-level security/);
  assert.equal((await state.db.query('select * from public.practice_questions')).rows.length, 0);

  // Deleting the answer removes its similar question.
  await state.db.exec('reset role');
  await state.db.query('delete from public.answers where id=$1', [answerId]);
  assert.equal((await state.db.query('select count(*)::int as n from public.practice_questions where id=$1', [similarId])).rows[0].n, 0);
});
