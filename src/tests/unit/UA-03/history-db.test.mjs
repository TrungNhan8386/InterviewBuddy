// UA-03 History – the SQL behind /api/history and /api/bookmarks (all migrations in PGlite).
// Filters by type and by day (Vietnam time), unfinished sessions, the Practice flag (Practice sessions
// are labelled and kept out of the score trend by the page), scores, and bookmarks of follow-up questions.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createFullDatabase, USER_A, USER_B } from '../support/db.mjs';

let t;
let s1, s2, open, practice;
beforeAll(async () => {
  t = await createFullDatabase();
  // 2026-11-30 17:30 UTC is already 2026-12-01 00:30 in Vietnam (boundary of the day filter).
  s1 = await t.session(USER_A, { type: 'technical', started: '2026-11-30T17:30:00Z', score: 6 });
  s2 = await t.session(USER_A, { type: 'behavioral', started: '2026-12-03T02:00:00Z', score: 8 });
  open = await t.session(USER_A, { type: 'hr', started: '2026-12-04T02:00:00Z', score: null });
  // A Practice session started from a practice question of s2.
  await t.as(null);
  const [pq] = await t.rows(`insert into public.practice_questions(session_id, user_id, position, criterion, content, language)
    values ($1, $2, 1, 'clarity', 'Explain it again, more clearly.', 'vi') returning id`, [s2.sessionId, USER_A]);
  practice = await t.session(USER_A, { type: 'behavioral', started: '2026-12-05T02:00:00Z', score: 9, practiceOf: pq.id });
  await t.session(USER_B, { type: 'technical', started: '2026-12-03T02:00:00Z' });
});
afterAll(() => t?.close());

const history = async (type = null, from = null, to = null) => {
  await t.as(USER_A);
  return (await t.rpc('read_interview_history', [type, from, to])).sessions;
};

describe('read_interview_history', () => {
  it('returns only the caller\'s sessions, newest first', async () => {
    const ids = (await history()).map((s) => s.id);
    expect(ids).toEqual([practice.sessionId, open.sessionId, s2.sessionId, s1.sessionId]);
  });

  it('marks the Practice session and gives its score; the page keeps it out of the trend', async () => {
    const rows = await history();
    const p = rows.find((s) => s.id === practice.sessionId);
    expect(p).toMatchObject({ isPractice: true, status: 'completed', overallScore: 9 });
    const trend = rows.filter((s) => !s.isPractice && s.overallScore !== null).map((s) => s.overallScore);
    expect(trend).toEqual([8, 6]);
  });

  it('unfinished session: no score, no end, no duration', async () => {
    const o = (await history()).find((s) => s.id === open.sessionId);
    expect(o).toMatchObject({ status: 'in_progress', overallScore: null, endedAt: null, durationSeconds: null });
  });

  it('completed session: duration from start to end (20 minutes)', async () => {
    expect((await history()).find((s) => s.id === s2.sessionId).durationSeconds).toBe(1200);
  });

  it('filters by type', async () => {
    expect((await history('technical')).map((s) => s.id)).toEqual([s1.sessionId]);
    expect((await history('hr')).map((s) => s.id)).toEqual([open.sessionId]);
  });

  it('day filter uses Vietnam time: from = to = the same day (boundary)', async () => {
    expect((await history(null, '2026-12-01', '2026-12-01')).map((s) => s.id)).toEqual([s1.sessionId]);
    expect(await history(null, '2026-11-30', '2026-11-30')).toEqual([]);
    expect((await history(null, '2026-12-03', null)).map((s) => s.id)).toEqual([practice.sessionId, open.sessionId, s2.sessionId]);
    expect((await history(null, null, '2026-12-02')).map((s) => s.id)).toEqual([s1.sessionId]);
  });

  it('no session matches → empty list (UC-11 AF2); from after to → BAD_INPUT; bad type → BAD_INPUT', async () => {
    expect(await history('technical', '2027-01-01')).toEqual([]);
    await t.as(USER_A);
    expect(await t.rpc('read_interview_history', [null, '2026-12-05', '2026-12-01'])).toEqual({ error: 'BAD_INPUT' });
    expect(await t.rpc('read_interview_history', ['coding', null, null])).toEqual({ error: 'BAD_INPUT' });
  });

  it('a user without sessions gets an empty list (UC-11 AF1)', async () => {
    const id = randomUUID();
    await t.as(null);
    await t.db.query('insert into auth.users(id) values ($1)', [id]);
    await t.as(id);
    expect((await t.rpc('read_interview_history', [null, null, null])).sessions).toEqual([]);
  });
});

describe('bookmarks of main and follow-up questions', () => {
  it('add, list newest first, remove; a follow-up question can be bookmarked too', async () => {
    await t.as(null);
    const followUp = randomUUID();
    await t.db.query("insert into public.questions(id, session_id, position, kind, content) values ($1, $2, 2, 'follow_up', 'Why did that work?')", [followUp, s2.sessionId]);
    await t.as(USER_A);
    expect(await t.rpc('set_question_bookmark', [s1.questionId, true])).toEqual({ questionId: s1.questionId, bookmarked: true });
    await t.db.query("select pg_sleep(0.01)");
    expect((await t.rpc('set_question_bookmark', [followUp, true])).bookmarked).toBe(true);
    const list = (await t.rpc('read_question_bookmarks')).bookmarks;
    expect(list.map((b) => b.questionId)).toEqual([followUp, s1.questionId]);
    expect(list[0]).toMatchObject({ sessionId: s2.sessionId, question: 'Why did that work?', type: 'behavioral', hasReport: true });
    await t.rpc('set_question_bookmark', [followUp, false]);
    expect((await t.rpc('read_question_bookmarks')).bookmarks.map((b) => b.questionId)).toEqual([s1.questionId]);
  });

  it('an unfinished session has no report to open from its bookmark', async () => {
    await t.as(USER_A);
    await t.rpc('set_question_bookmark', [open.questionId, true]);
    const b = (await t.rpc('read_question_bookmarks')).bookmarks.find((x) => x.questionId === open.questionId);
    expect(b.hasReport).toBe(false);
  });

  it('null flag → BAD_INPUT; unknown question → NOT_FOUND', async () => {
    await t.as(USER_A);
    expect(await t.rpc('set_question_bookmark', [s1.questionId, null])).toEqual({ error: 'BAD_INPUT' });
    expect(await t.rpc('set_question_bookmark', [randomUUID(), true])).toEqual({ error: 'NOT_FOUND' });
  });
});
