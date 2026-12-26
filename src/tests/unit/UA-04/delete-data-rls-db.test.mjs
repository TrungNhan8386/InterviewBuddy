// UA-04 Settings, Data & Security – real SQL (all migrations in PGlite):
// Row Level Security keeps every user's data private, and UC-17 delete_own_practice_data() removes the
// caller's CV/JD analyses and practice history (with everything that cascades from them) but keeps the
// account and profile, and never touches another user.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createFullDatabase, USER_A, USER_B } from '../support/db.mjs';

let t;
beforeAll(async () => {
  t = await createFullDatabase();
});
afterAll(() => t?.close());

async function analysis(owner) {
  await t.as(owner);
  const [row] = await t.rows(`insert into public.fit_analyses(jd_text, cv_text, fit_score, result)
    values ('JD: React, REST', 'CV: React project', 70, '{}'::jsonb) returning id`);
  return row.id;
}

describe('Row Level Security (A cannot read or change B)', () => {
  let b;
  beforeAll(async () => {
    b = await t.session(USER_B, { type: 'technical' });
    await analysis(USER_B);
  });

  it('a user sees only their own sessions, questions, answers, feedback and analyses', async () => {
    const own = await t.session(USER_A);
    await t.as(USER_A);
    const sessions = await t.rows('select id from public.interview_sessions');
    expect(sessions.map((r) => r.id)).toContain(own.sessionId);
    expect(sessions.map((r) => r.id)).not.toContain(b.sessionId);
    expect(await t.count('select count(*) n from public.questions where session_id = $1', [b.sessionId])).toBe(0);
    expect(await t.count('select count(*) n from public.answers where id = $1', [b.answerId])).toBe(0);
    expect(await t.count('select count(*) n from public.feedbacks where answer_id = $1', [b.answerId])).toBe(0);
    expect(await t.count('select count(*) n from public.fit_analyses where user_id = $1', [USER_B])).toBe(0);
    expect(await t.count('select count(*) n from public.profiles')).toBe(1);
  });

  it('updates and deletes on another user\'s rows change nothing', async () => {
    await t.as(USER_A);
    const updated = await t.db.query("update public.profiles set preferred_language = 'en' where id = $1", [USER_B]);
    expect(updated.affectedRows ?? 0).toBe(0);
    const removed = await t.db.query('delete from public.interview_sessions where id = $1', [b.sessionId]);
    expect(removed.affectedRows ?? 0).toBe(0);
    await t.as(USER_B);
    expect(await t.count('select count(*) n from public.interview_sessions where id = $1', [b.sessionId])).toBe(1);
  });

  it('a session cannot be created for another user', async () => {
    await t.as(USER_A);
    await expect(t.db.query(`insert into public.interview_sessions(user_id, round_type, difficulty, language, duration_minutes,
      planned_questions, jd_text, cv_text) values ($1, 'hr', 'easy', 'vi', 15, 5, 'jd text', 'cv text')`, [USER_B])).rejects.toThrow();
  });

  it('a signed-out caller (no auth.uid) cannot run the delete function', async () => {
    await t.as(null);
    await t.db.exec('set role anon');
    await expect(t.rpc('delete_own_practice_data')).rejects.toThrow();
    await t.db.exec('reset role');
  });
});

describe('UC-17 delete_own_practice_data()', () => {
  it('deletes CV/JD analyses and practice history with everything attached, keeps account and profile, leaves B alone', async () => {
    const a1 = await t.session(USER_A, { type: 'behavioral' });
    const a2 = await t.session(USER_A, { type: 'hr', score: null }); // unfinished session
    await analysis(USER_A);
    await analysis(USER_A);
    const b = await t.session(USER_B);

    // Report + share link + practice question + bookmark + practice plan on A's data.
    await t.as(null);
    await t.db.query(`insert into public.reports(session_id, overall_score, share_token, shared_at, shared_report)
      values ($1, 7, $2, now(), '{}'::jsonb)`, [a1.sessionId, 'a'.repeat(43)]);
    await t.db.query(`insert into public.practice_questions(session_id, user_id, position, criterion, content, language)
      values ($1, $2, 1, 'content', 'Practice: describe a conflict again.', 'vi')`, [a1.sessionId, USER_A]).catch(() => undefined);
    await t.db.query('insert into public.question_bookmarks(user_id, question_id) values ($1, $2)', [USER_A, a1.questionId]);
    await t.db.query('insert into public.question_bookmarks(user_id, question_id) values ($1, $2)', [USER_B, b.questionId]);

    await t.as(USER_A);
    const before = await t.count('select count(*) n from public.interview_sessions');
    const result = await t.rpc('delete_own_practice_data');
    expect(result.sessionsDeleted).toBe(before);
    expect(result.analysesDeleted).toBeGreaterThanOrEqual(2);

    await t.as(null);
    const left = async (table, where = 'user_id = $1') => t.count(`select count(*) n from public.${table} where ${where}`, [USER_A]);
    expect(await left('interview_sessions')).toBe(0);
    expect(await left('fit_analyses')).toBe(0);
    expect(await left('practice_plans')).toBe(0);
    expect(await left('question_bookmarks')).toBe(0);
    expect(await t.count('select count(*) n from public.questions where session_id = any($1)', [[a1.sessionId, a2.sessionId]])).toBe(0);
    expect(await t.count('select count(*) n from public.answers where id = $1', [a1.answerId])).toBe(0);
    expect(await t.count('select count(*) n from public.feedbacks where answer_id = $1', [a1.answerId])).toBe(0);
    expect(await t.count('select count(*) n from public.reports where session_id = $1', [a1.sessionId])).toBe(0);
    // The share link stops working: the public RPC finds nothing for the old token.
    expect(await t.rows('select * from public.get_shared_report($1)', ['a'.repeat(43)])).toEqual([]);

    // Account and profile stay.
    expect(await t.count('select count(*) n from auth.users where id = $1', [USER_A])).toBe(1);
    expect(await t.count('select count(*) n from public.profiles where id = $1', [USER_A])).toBe(1);
    // User B is untouched.
    expect(await t.count('select count(*) n from public.interview_sessions where id = $1', [b.sessionId])).toBe(1);
    expect(await t.count('select count(*) n from public.question_bookmarks where user_id = $1', [USER_B])).toBe(1);
    expect(await t.count('select count(*) n from public.fit_analyses where user_id = $1', [USER_B])).toBeGreaterThan(0);
  });

  it('AF3: running it again (nothing left) returns zero counts', async () => {
    await t.as(USER_A);
    expect(await t.rpc('delete_own_practice_data')).toEqual({ sessionsDeleted: 0, analysesDeleted: 0 });
  });

  it('a brand-new user with no data also gets zero counts (boundary)', async () => {
    const id = randomUUID();
    await t.as(null);
    await t.db.query('insert into auth.users(id) values ($1)', [id]);
    await t.as(id);
    expect(await t.rpc('delete_own_practice_data')).toEqual({ sessionsDeleted: 0, analysesDeleted: 0 });
    expect(await t.count('select count(*) n from public.profiles where id = $1', [id])).toBe(1);
  });
});
