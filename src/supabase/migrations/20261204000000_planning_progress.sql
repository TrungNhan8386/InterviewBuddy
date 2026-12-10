begin;
alter table public.practice_plans add column progress_version bigint not null default 0, add column context_meta jsonb not null default '{}'::jsonb;
alter function public.valid_practice_plan_payload(jsonb) rename to valid_practice_plan_generation_payload;
create function public.valid_practice_plan_payload(p_payload jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare item jsonb; tasks jsonb:='[]';
begin
 for item in select value from jsonb_array_elements(p_payload->'tasks') loop
  if jsonb_typeof(item->'completed') is distinct from 'boolean' or item->>'criterion' not in ('content','star','clarity','confidence') then return false;end if;
  item:=jsonb_set(item,'{completed}','false');
  if not (p_payload->>'general')::boolean then item:=jsonb_set(item,'{criterion}',p_payload->'weakCriteria'->0);end if;
  tasks:=tasks||jsonb_build_array(item);
 end loop;
 return public.valid_practice_plan_generation_payload(jsonb_set(p_payload,'{tasks}',tasks));
exception when others then return false;
end $$;
alter table public.practice_plans drop constraint practice_plan_calendar_valid;
alter table public.practice_plans add constraint practice_plan_calendar_valid check(public.valid_practice_plan_payload(payload));
create or replace function public.read_practice_plan() returns jsonb language sql security definer set search_path='' as $$
 select payload||jsonb_build_object('id',id,'createdAt',created_at,'progressVersion',progress_version,'contextMeta',context_meta) from public.practice_plans where user_id=auth.uid()
$$;
alter function public.finish_practice_plan(uuid,text,jsonb) rename to finish_practice_plan_internal;
revoke all on function public.finish_practice_plan_internal(uuid,text,jsonb) from public,anon,authenticated;
create function public.finish_practice_plan(p_token uuid,p_fingerprint text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.valid_practice_plan_generation_payload(p_payload) then return jsonb_build_object('error','INVALID_OUTPUT');end if;
 return public.finish_practice_plan_internal(p_token,p_fingerprint,p_payload);
end $$;
create function public.update_practice_plan_task(p_plan_id uuid,p_date text,p_completed boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare plan public.practice_plans%rowtype; idx integer;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501';end if;
 if p_completed is null then return jsonb_build_object('error','BAD_INPUT');end if;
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
create function public.claim_practice_plan_versioned(p_fingerprint text,p_plan_id uuid,p_version bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare plan public.practice_plans%rowtype;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501';end if;
 perform 1 from public.profiles where id=auth.uid() for update;
 select * into plan from public.practice_plans where user_id=auth.uid();
 if plan.id is distinct from p_plan_id or coalesce(plan.progress_version,0) is distinct from p_version then return jsonb_build_object('error','PLAN_CHANGED');end if;
 return public.claim_practice_plan(p_fingerprint);
end $$;
create function public.finish_practice_plan_context(p_token uuid,p_fingerprint text,p_payload jsonb,p_meta jsonb,p_replan boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; old jsonb; item jsonb; matching jsonb; today text:=to_char(now() at time zone 'Asia/Ho_Chi_Minh','YYYY-MM-DD');
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501';end if;
 perform 1 from public.profiles where id=auth.uid() for update;
 if jsonb_typeof(p_meta) is distinct from 'object' then return jsonb_build_object('error','BAD_INPUT');end if;
 if p_replan then
 select payload into old from public.practice_plans where user_id=auth.uid();
 if old is null or p_payload->'dates' is distinct from old->'dates' or p_payload->'interviewDate' is distinct from old->'interviewDate' then return jsonb_build_object('error','PLAN_CHANGED');end if;
 for item in select value from jsonb_array_elements(old->'tasks') loop
 select value into matching from jsonb_array_elements(p_payload->'tasks') where value->'date'=item->'date';
 if ((item->>'completed')::boolean or item->>'date'<today) and matching is distinct from item then return jsonb_build_object('error','INVALID_OUTPUT');end if;
 if not (item->>'completed')::boolean and item->>'date'>=today and (matching->'completed' is distinct from 'false'::jsonb or (not (p_payload->>'general')::boolean and not ((p_payload->'weakCriteria') ? (matching->>'criterion')))) then return jsonb_build_object('error','INVALID_OUTPUT');end if;
 end loop;
 result:=public.finish_practice_plan_internal(p_token,p_fingerprint,p_payload);
 else result:=public.finish_practice_plan(p_token,p_fingerprint,p_payload);end if;
 if result ? 'error' then return result;end if;
 update public.practice_plans set context_meta=p_meta,progress_version=0 where user_id=auth.uid();
 return public.read_practice_plan();
end $$;
revoke all on function public.valid_practice_plan_payload(jsonb),public.valid_practice_plan_generation_payload(jsonb) from public,anon,authenticated;
revoke all on function public.update_practice_plan_task(uuid,text,boolean),public.claim_practice_plan_versioned(text,uuid,bigint),public.finish_practice_plan_context(uuid,text,jsonb,jsonb,boolean),public.finish_practice_plan(uuid,text,jsonb) from public,anon;
grant execute on function public.update_practice_plan_task(uuid,text,boolean),public.claim_practice_plan_versioned(text,uuid,bigint),public.finish_practice_plan_context(uuid,text,jsonb,jsonb,boolean),public.finish_practice_plan(uuid,text,jsonb) to authenticated;
commit;
