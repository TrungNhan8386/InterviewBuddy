-- UC-15 Share report by link, UC-16 View shared report (SCRUM-251, SCRUM-252). Owner: Nhân.
-- Contract: docs/api/SHARE_API_v1.md
--
-- The reports table already has share_token and shared_at (initial schema). This adds the
-- read-only copy of the report that a mentor sees, and one function that returns it by token.
--
-- Why a copy: the report is computed from the answers, and the answers must not reach the
-- mentor (UC-16 step 3). The copy is made by the owner's own request (RLS) when the link is
-- created, and refreshed each time the owner opens the report. It has the scores, the
-- indicators, the AI summary and the questions, without answer texts, ids or other sessions.
--
-- The mentor has no account, so the public API calls get_shared_report() with the anon key.
-- It is security definer and returns only the row whose token matches: the reports table
-- itself stays closed to anon by RLS. No service_role key is needed.
begin;

alter table public.reports add column shared_report jsonb;

-- A link is either fully on (token, time and copy) or fully off. Tokens are 32 random bytes
-- in base64url (43 characters), made by the server with crypto.randomBytes.
alter table public.reports add constraint reports_share_link_valid check (
  (share_token is null and shared_at is null and shared_report is null)
  or (share_token ~ '^[A-Za-z0-9_-]{43}$' and shared_at is not null
      and jsonb_typeof(shared_report) = 'object')
);

create function public.get_shared_report(p_token text)
returns table (shared_at timestamptz, report jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select r.shared_at, r.shared_report
  from public.reports r
  where p_token ~ '^[A-Za-z0-9_-]{43}$'
    and r.share_token = p_token
    and r.shared_report is not null
$$;

revoke all on function public.get_shared_report(text) from public;
grant execute on function public.get_shared_report(text) to anon, authenticated;

comment on column public.reports.shared_report is
  'Read-only copy of the report for the share link (UC-16): no answer texts, ids or other sessions. Null when not shared.';
comment on function public.get_shared_report(text) is
  'UC-16: the shared copy of a report by its link token, or no row when the link was revoked or never existed.';

commit;
