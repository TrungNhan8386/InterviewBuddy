// In-memory Postgres (PGlite) with ALL migrations of supabase/migrations applied, for unit tests that need
// the real SQL: Row Level Security, RPC functions and ON DELETE CASCADE. Owner: Nhân (UA-01..UA-04).
// Like Supabase, the "authenticated" role has table privileges and RLS decides which rows it sees.
import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';

const MIGRATIONS = new URL('../../../supabase/migrations/', import.meta.url);
export const USER_A = '00000000-0000-4000-8000-00000000000a';
export const USER_B = '00000000-0000-4000-8000-00000000000b';

export async function createFullDatabase() {
  const db = new PGlite();
  await db.exec(`create role authenticated; create role anon; create role service_role; create schema auth;
    create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to authenticated, anon;`);
  for (const file of (await readdir(MIGRATIONS)).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL(file, MIGRATIONS), 'utf8'));
  }
  await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated;
    insert into auth.users(id, email) values ('${USER_A}', 'a@test.local'), ('${USER_B}', 'b@test.local');`);

  /** Acts as the given user (auth.uid()), or as the database owner when id is null. */
  async function as(id) {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id ?? '']);
    if (id) await db.exec('set role authenticated');
  }
  async function rpc(name, args = []) {
    const result = await db.query(`select public.${name}(${args.map((_, i) => `$${i + 1}`).join(',')}) as r`, args);
    return result.rows[0].r;
  }
  const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
  const count = async (sql, params = []) => Number((await db.query(sql, params)).rows[0].n);

  /**
   * One interview session of `owner` with one answered question, written as the owner (RLS insert
   * checks run). With `score` the answer gets feedback and the session is completed.
   */
  async function session(owner, { type = 'behavioral', started = '2026-12-01T03:00:00Z', score = 7, practiceOf = null } = {}) {
    await as(owner);
    const sessionId = randomUUID();
    const questionId = randomUUID();
    await db.query(`insert into public.interview_sessions(id, round_type, difficulty, language, target_position,
      duration_minutes, planned_questions, jd_text, cv_text, started_at)
      values ($1, $2, 'medium', 'vi', 'Frontend Intern', 15, 5, 'Use React and REST APIs in a small team.',
      'Built a React app that calls a REST API.', $3)`, [sessionId, type, started]);
    await db.query("insert into public.questions(id, session_id, position, content) values ($1, $2, 1, 'Tell me about a conflict.')", [questionId, sessionId]);
    const [answer] = await rows("insert into public.answers(question_id, content) values ($1, 'I listened first, then we agreed on a plan.') returning id", [questionId]);
    await as(null);
    if (practiceOf) {
      await db.query('update public.interview_sessions set source_practice_question_id = $2 where id = $1', [sessionId, practiceOf]);
    }
    if (score !== null) {
      await db.query(`insert into public.feedbacks(answer_id, content_score, structure_score, clarity_score, confidence_score,
        overall_score, explanation) values ($1, $2::smallint, $2::smallint, $2::smallint, $2::smallint, $2::numeric, 'Clear answer.')`, [answer.id, score]);
      await db.query("update public.interview_sessions set status = 'completed', ended_at = started_at + interval '20 minutes' where id = $1", [sessionId]);
    }
    return { sessionId, questionId, answerId: answer.id };
  }
  return { db, as, rpc, rows, count, session, close: () => db.close() };
}
