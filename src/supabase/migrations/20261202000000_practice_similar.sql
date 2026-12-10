-- InterviewBuddy – UC-08 AF3 / UC-10 AF7 "Practice Similar Question" (SCRUM-261, BUG-08). Owner: Khang.
-- Apply after 20261127000000_practice_session_mode.sql:
-- Supabase dashboard > SQL Editor > New query > paste this file > Run.
--
-- From the feedback of one answer, POST /api/practice/similar asks the AI for ONE
-- similar question for the weakest criterion of that answer, saves it in
-- practice_questions with source_answer_id, and opens it as a "single" practice
-- session (no follow-up, no time limit, no report). The chat page then links back
-- to the original interview, which shows the same feedback again (UC-06 AF8).
--
-- 1. practice_questions.source_answer_id: null for the report set (UC-10 basic flow),
--    the answer id for a similar question. At most one similar question per answer,
--    so pressing the button again reuses it without another AI call.
-- 2. The report set keeps "one set per session" through a partial unique index.
-- 3. start_practice_session(id, 'all') only goes through the report set.
-- Contract: docs/api/PRACTICE_API_v1.md (section "Practice similar question")

alter table public.practice_questions
  add column source_answer_id uuid references public.answers (id) on delete cascade;

comment on column public.practice_questions.source_answer_id is
  'UC-08 AF3: the answer whose feedback asked for this similar question. Null for the targeted set of a report (UC-10).';

alter table public.practice_questions drop constraint practice_questions_session_id_position_key;
create unique index practice_questions_set_position_key
  on public.practice_questions (session_id, position) where source_answer_id is null;
create unique index practice_questions_source_answer_key
  on public.practice_questions (source_answer_id) where source_answer_id is not null;

-- The answer must belong to the caller (the session is already checked by the existing policy).
create policy "practice_questions: own source answer" on public.practice_questions
  as restrictive for insert to authenticated
  with check (source_answer_id is null or public.owns_answer(source_answer_id));

create or replace function public.start_practice_session(p_practice_question_id uuid, p_mode text default 'single')
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  pq  public.practice_questions%rowtype;
  src public.interview_sessions%rowtype;
  cur public.interview_sessions%rowtype;
  first_q public.practice_questions%rowtype;
  ids uuid[];
  new_id uuid;
begin
  if p_mode is null or p_mode not in ('single', 'all') then
    return jsonb_build_object('error', 'BAD_INPUT');
  end if;
  select * into pq from public.practice_questions
    where id = p_practice_question_id and user_id = (select auth.uid()) for update;
  if not found then return jsonb_build_object('error', 'NOT_FOUND'); end if;

  select * into src from public.interview_sessions where id = pq.session_id;
  if not found then return jsonb_build_object('error', 'NOT_FOUND'); end if;

  -- Pressing the button again while that practice is still open opens it again.
  -- There is no time limit, so an open practice stays open until it is finished or ended.
  if p_mode = 'single' then
    if pq.practice_session_id is not null then
      select * into cur from public.interview_sessions
        where id = pq.practice_session_id and status = 'in_progress' and practice_mode = 'single';
      if found then return jsonb_build_object('sessionId', cur.id, 'resumed', true); end if;
    end if;
    ids := array[pq.id];
  else
    select * into cur from public.interview_sessions
      where practice_source_session_id = src.id and practice_mode = 'all' and status = 'in_progress'
      order by created_at desc limit 1;
    if found then return jsonb_build_object('sessionId', cur.id, 'resumed', true); end if;
    -- Only the report set; a "Practice Similar Question" item is never part of it.
    select array_agg(id order by position) into ids
      from public.practice_questions where session_id = src.id and source_answer_id is null;
  end if;

  select * into first_q from public.practice_questions where id = ids[1];

  -- Same settings, JD and CV as the reported interview. duration_minutes keeps a
  -- valid value for the column check, but practice sessions have no time limit:
  -- practice_next_turn() never looks at it and the chat page hides the timer.
  insert into public.interview_sessions (
    fit_analysis_id, title, round_type, difficulty, language, planned_questions,
    jd_text, cv_text, target_position, interview_date, duration_minutes, input_mode,
    started_at, source_practice_question_id,
    practice_mode, practice_question_ids, practice_source_session_id)
  values (
    src.fit_analysis_id, left('Practice: ' || coalesce(src.target_position, src.round_type), 200),
    src.round_type, src.difficulty, first_q.language, cardinality(ids),
    src.jd_text, src.cv_text, src.target_position, null, 15, src.input_mode,
    clock_timestamp(), first_q.id,
    p_mode, ids, src.id)
  returning id into new_id;

  insert into public.questions (session_id, position, kind, topic, content)
    values (new_id, 1, 'main', public.practice_topic(first_q.criterion, first_q.language), first_q.content);

  if p_mode = 'single' then
    update public.practice_questions set practice_session_id = new_id where id = pq.id;
  end if;
  return jsonb_build_object('sessionId', new_id, 'resumed', false);
end;
$$;

revoke all on function public.start_practice_session(uuid, text) from public, anon;
grant execute on function public.start_practice_session(uuid, text) to authenticated;
