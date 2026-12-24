-- ════════════════════════════════════════════════════════════════════
-- Keel CRM v2: who opened, changed or deleted what (run after 0047)
--
--   audit_log       one line each time a record is added, changed or deleted, and each time a client's page is opened
--                   or their details are taken out of Keel. It holds who, when, which record and WHICH answers changed,
--                   never the answers themselves, so it is not a second copy of anyone's benefits or health.
--   keel_audit()    writes the line, on the tables that hold people, homes, money and rules.
--   keel_note()     the app says a client's page was opened (once in 30 minutes each), exported or shared.
-- Only the owner can read it, and nobody can change or delete a line through the app. The machine clears lines over
-- two years old.
--
-- Backup: a new table only; no existing rows change.
--
-- Rollback (Supabase SQL Editor):
--   drop function if exists keel_audit() cascade;
--   drop function if exists keel_note(text, uuid, text);
--   drop table if exists audit_log;
--
-- Idempotent; safe to re-run.
-- ════════════════════════════════════════════════════════════════════

create table if not exists audit_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor       uuid,                           -- null: Keel itself (the website form, the machine)
  action      text not null check (action in ('viewed', 'added', 'changed', 'deleted', 'exported', 'shared', 'erased')),
  table_name  text not null,
  record_id   text,
  client_id   uuid,                           -- the client it is about, when it is about one
  fields      text[],                         -- the names of what changed, never the values
  note        text
);
create index if not exists audit_log_at_idx on audit_log (at desc);
create index if not exists audit_log_client_idx on audit_log (client_id, at desc);
alter table audit_log enable row level security;
revoke all on audit_log from anon, authenticated;
grant select on audit_log to authenticated;
do $$ begin
  create policy audit_log_owner on audit_log for select to authenticated using ((select is_keel_owner()));
exception when duplicate_object then null; end $$;

create or replace function keel_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  n jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  changed text[];
begin
  if tg_table_name = 'settings' then
    -- the team's rules only: each person's own settings are their business
    if r ->> 'key' <> 'app' then return null; end if;
    o := coalesce(o -> 'value', '{}'::jsonb); n := coalesce(n -> 'value', '{}'::jsonb);
  end if;
  if tg_op = 'UPDATE' then
    select array_agg(e.key order by e.key) into changed from jsonb_each(n) e
      where o -> e.key is distinct from e.value and e.key not in ('updated_at', 'stage_changed_at');
    if changed is null then return null; end if;
  end if;
  insert into public.audit_log (actor, action, table_name, record_id, client_id, fields)
  values (auth.uid(), case tg_op when 'INSERT' then 'added' when 'UPDATE' then 'changed' else 'deleted' end, tg_table_name,
    coalesce(r ->> 'id', r ->> 'user_id', r ->> 'key'),
    case when tg_table_name = 'applicants' then (r ->> 'id')::uuid else (r ->> 'applicant_id')::uuid end, changed);
  return null;
end $$;

do $$ declare t text; begin
  foreach t in array array['applicants', 'calls', 'deals', 'receivables', 'placements', 'properties', 'providers', 'officers', 'requests',
    'inbox_items', 'council_schemes', 'settings', 'team_members'] loop
    execute format('drop trigger if exists keel_audit on public.%I', t);
    execute format('create trigger keel_audit after insert or update or delete on public.%I for each row execute function public.keel_audit()', t);
  end loop;
end $$;

create or replace function keel_note(p_action text, p_client uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.keel_allowed() then return; end if;
  if p_action not in ('viewed', 'exported', 'shared') then raise exception 'Unknown action: %', p_action; end if;
  -- going back and forth between pages is one look, not ten
  if p_action = 'viewed' and exists (select 1 from public.audit_log l where l.client_id = p_client and l.actor = auth.uid()
    and l.action = 'viewed' and l.at > now() - interval '30 minutes') then return; end if;
  insert into public.audit_log (actor, action, table_name, record_id, client_id, note)
  values (auth.uid(), p_action, 'applicants', p_client::text, p_client, left(p_note, 200));
end $$;

revoke all on function keel_audit(), keel_note(text, uuid, text) from public;
do $$ begin
  revoke all on function keel_audit(), keel_note(text, uuid, text) from anon;
  revoke all on function keel_audit() from authenticated;
end $$;
grant execute on function keel_note(text, uuid, text) to authenticated;

select keel_guard();
