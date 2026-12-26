begin;
create table public.question_bookmarks(user_id uuid not null references public.profiles(id) on delete cascade,question_id uuid not null references public.questions(id) on delete cascade,created_at timestamptz not null default now(),primary key(user_id,question_id));
create index question_bookmarks_recent on public.question_bookmarks(user_id,created_at desc,question_id);
alter table public.question_bookmarks enable row level security;
create policy read_own_bookmarks on public.question_bookmarks for select to authenticated using(user_id=(select auth.uid()));
grant select on public.question_bookmarks to authenticated;
create function public.read_interview_history(p_type text default null,p_from date default null,p_to date default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501';end if;
 if (p_type is not null and p_type not in ('technical','behavioral','hr')) or (p_from is not null and p_to is not null and p_from>p_to) then return jsonb_build_object('error','BAD_INPUT');end if;
 select coalesce(jsonb_agg(row order by stamp desc,id desc),'[]') into result from (
 select s.id,coalesce(s.started_at,s.created_at) stamp,jsonb_build_object('id',s.id,'targetPosition',s.target_position,'type',s.round_type,'difficulty',s.difficulty,'language',s.language,'status',s.status,
 'isPractice',coalesce((to_jsonb(s)->>'source_practice_question_id') is not null,false),
 'startedAt',coalesce(s.started_at,s.created_at),'endedAt',s.ended_at,'durationSeconds',case when s.started_at is not null and s.ended_at is not null then greatest(0,round(extract(epoch from s.ended_at-s.started_at))) else null end,
 'overallScore',case when s.status='completed' then coalesce((select round(avg(f.overall_score),1) from public.questions q join public.answers a on a.question_id=q.id join public.feedbacks f on f.answer_id=a.id where q.session_id=s.id),r.overall_score) else null end) row
 from public.interview_sessions s left join public.reports r on r.session_id=s.id where s.user_id=auth.uid()
 and (p_type is null or s.round_type=p_type)
 and (p_from is null or (coalesce(s.started_at,s.created_at) at time zone 'Asia/Ho_Chi_Minh')::date>=p_from)
 and (p_to is null or (coalesce(s.started_at,s.created_at) at time zone 'Asia/Ho_Chi_Minh')::date<=p_to)
 ) sessions;
 return jsonb_build_object('sessions',result);
end $$;
create function public.set_question_bookmark(p_question_id uuid,p_completed boolean) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501';end if;
 if p_completed is null then return jsonb_build_object('error','BAD_INPUT');end if;
 if not exists(select 1 from public.questions q join public.interview_sessions s on s.id=q.session_id where q.id=p_question_id and s.user_id=auth.uid()) then return jsonb_build_object('error','NOT_FOUND');end if;
 if p_completed then insert into public.question_bookmarks(user_id,question_id) values(auth.uid(),p_question_id) on conflict do nothing;
 else delete from public.question_bookmarks where user_id=auth.uid() and question_id=p_question_id;end if;
 return jsonb_build_object('questionId',p_question_id,'bookmarked',p_completed);
end $$;
create function public.read_question_bookmarks() returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501';end if;
 select coalesce(jsonb_agg(jsonb_build_object('questionId',q.id,'sessionId',s.id,'question',q.content,'type',s.round_type,'targetPosition',s.target_position,'sessionStartedAt',coalesce(s.started_at,s.created_at),'createdAt',b.created_at,'hasReport',s.status='completed') order by b.created_at desc,q.id),'[]') into result
 from public.question_bookmarks b join public.questions q on q.id=b.question_id join public.interview_sessions s on s.id=q.session_id where b.user_id=auth.uid() and s.user_id=auth.uid();
 return jsonb_build_object('bookmarks',result);
end $$;
revoke all on function public.read_interview_history(text,date,date),public.set_question_bookmark(uuid,boolean),public.read_question_bookmarks() from public,anon;
grant execute on function public.read_interview_history(text,date,date),public.set_question_bookmark(uuid,boolean),public.read_question_bookmarks() to authenticated;
commit;
