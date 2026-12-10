begin;
-- Follow-up to the two already handed-off migrations. Keep their content intact.
-- Enforce identity and stored-shape checks at the direct RPC boundary as well.
create or replace function public.valid_practice_plan_payload(p_payload jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare item jsonb; tasks jsonb:='[]';
begin
 for item in select value from jsonb_array_elements(p_payload->'tasks') loop
  if jsonb_typeof(item->'criterion') is distinct from 'string' or jsonb_typeof(item->'completed') is distinct from 'boolean' or item->>'criterion' not in ('content','star','clarity','confidence') then return false;end if;
  item:=jsonb_set(item,'{completed}','false');
  if not (p_payload->>'general')::boolean then item:=jsonb_set(item,'{criterion}',p_payload->'weakCriteria'->0);end if;
  tasks:=tasks||jsonb_build_array(item);
 end loop;
 return public.valid_practice_plan_generation_payload(jsonb_set(p_payload,'{tasks}',tasks));
exception when others then return false;
end $$;
create or replace function public.update_practice_plan_task(p_plan_id uuid,p_date text,p_completed boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare plan public.practice_plans%rowtype; idx integer;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501';end if;
 if p_plan_id is null or p_date is null or p_completed is null then return jsonb_build_object('error','BAD_INPUT');end if;
 perform 1 from public.profiles where id=auth.uid() for update;
 select * into plan from public.practice_plans where user_id=auth.uid();
 if not found then return jsonb_build_object('error','NOT_FOUND');end if;
 if plan.id<>p_plan_id then return jsonb_build_object('error','PLAN_CHANGED');end if;
 if exists(select 1 from public.practice_plan_leases where user_id=auth.uid() and expires_at>now()) then return jsonb_build_object('error','GENERATION_IN_PROGRESS');end if;
 select ordinality::integer-1 into idx from jsonb_array_elements(plan.payload->'tasks') with ordinality where value->>'date'=p_date;
 if idx is null then return jsonb_build_object('error','NOT_FOUND');end if;
 if (plan.payload->'tasks'->idx->>'completed')::boolean is distinct from p_completed then
 update public.practice_plans set payload=jsonb_set(payload,array['tasks',idx::text,'completed'],to_jsonb(p_completed)),progress_version=progress_version+1 where user_id=auth.uid();end if;
 return public.read_practice_plan();
end $$;
create or replace function public.claim_practice_plan_versioned(p_fingerprint text,p_plan_id uuid,p_version bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare plan public.practice_plans%rowtype;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501';end if;
 if p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$' or p_version is null or p_version<0 then return jsonb_build_object('error','BAD_INPUT');end if;
 perform 1 from public.profiles where id=auth.uid() for update;
 select * into plan from public.practice_plans where user_id=auth.uid();
 if plan.id is distinct from p_plan_id or coalesce(plan.progress_version,0) is distinct from p_version then return jsonb_build_object('error','PLAN_CHANGED');end if;
 return public.claim_practice_plan(p_fingerprint);
end $$;
create or replace function public.read_question_bookmarks() returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501';end if;
 select coalesce(jsonb_agg(jsonb_build_object('questionId',q.id,'sessionId',s.id,'question',q.content,'type',s.round_type,'targetPosition',s.target_position,'sessionStartedAt',coalesce(s.started_at,s.created_at),'createdAt',b.created_at,'hasReport',s.status='completed' and exists(select 1 from public.questions rq join public.answers ra on ra.question_id=rq.id join public.feedbacks rf on rf.answer_id=ra.id where rq.session_id=s.id)) order by b.created_at desc,q.id),'[]') into result
 from public.question_bookmarks b join public.questions q on q.id=b.question_id join public.interview_sessions s on s.id=q.session_id where b.user_id=auth.uid() and s.user_id=auth.uid();
 return jsonb_build_object('bookmarks',result);
end $$;
alter table public.practice_plans drop constraint practice_plan_calendar_valid;
alter table public.practice_plans add constraint practice_plan_calendar_valid check(public.valid_practice_plan_payload(payload));
-- CREATE OR REPLACE preserves existing ownership and execution ACLs.
commit;
