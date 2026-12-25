-- ════════════════════════════════════════════════════════════════════
-- Keel CRM v2: tasks (run after 0052)
--
-- Something to do by a day, for one person, about a client, a property, a council or a provider (or nothing in
-- particular). A client's own next step stays where it is; tasks are for everything else. Done ones are kept, with who
-- and when.
--
-- Backup: a new table only; no existing rows change.
--
-- Rollback (Supabase SQL Editor):
--   drop trigger if exists keel_forget_tasks on audit_log; drop function if exists keel_forget_tasks();
--   drop table if exists tasks;
--   (then run 0049 again, for the copy of a person's details as it was)
--
-- Idempotent; safe to re-run.
-- ════════════════════════════════════════════════════════════════════

create table if not exists tasks (
  id            uuid primary key default gen_random_uuid(),
  title         text not null check (length(trim(title)) between 1 and 200),
  due_on        date not null,
  owner_id      uuid,                        -- whose it is; empty: nobody's yet
  applicant_id  uuid references applicants(id) on delete cascade,
  property_id   uuid references properties(id) on delete cascade,
  provider_id   uuid references providers(id) on delete set null,
  council       text,
  done_at       timestamptz,
  done_by       uuid,
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists tasks_open_idx on tasks (due_on) where done_at is null;
create index if not exists tasks_applicant_idx on tasks (applicant_id);
alter table tasks enable row level security;
grant select, insert, update, delete on tasks to authenticated;
do $$ begin
  create policy tasks_team on tasks for all to authenticated using (true) with check (true);
exception when duplicate_object then null; end $$;

drop trigger if exists keel_audit on tasks;
create trigger keel_audit after insert or update or delete on tasks for each row execute function keel_audit();

-- A client erased whose money stays on file is not deleted (0049): their tasks go with their details
create or replace function keel_forget_tasks() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.tasks t where t.applicant_id = new.client_id;
  return null;
end $$;
drop trigger if exists keel_forget_tasks on audit_log;
create trigger keel_forget_tasks after insert on audit_log for each row when (new.action = 'erased' and new.client_id is not null) execute function keel_forget_tasks();
revoke all on function keel_forget_tasks() from public;
do $$ begin revoke all on function keel_forget_tasks() from anon, authenticated; end $$;

-- A copy of everything held about one person (0049) includes their tasks
create or replace function keel_person_record(p_client uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare items uuid[]; out jsonb;
begin
  if not (public.is_keel_owner() and public.keel_allowed()) then raise exception 'Only the owner can export a client''s data'; end if;
  if not exists (select 1 from public.applicants where id = p_client) then raise exception 'Client not found'; end if;
  items := public.keel_person_items(p_client);
  select jsonb_build_object(
    'client', (select to_jsonb(a) - 'assigned_to' - 'tier_locked' - 'referred_by' from public.applicants a where a.id = p_client),
    'timeline', (select coalesce(jsonb_agg(jsonb_build_object('at', x.created_at, 'kind', x.kind, 'words', x.body) order by x.created_at), '[]') from public.activities x where x.entity_type = 'applicant' and x.entity_id = p_client),
    'calls', (select coalesce(jsonb_agg(jsonb_build_object('at', c.created_at, 'direction', c.direction, 'outcome', c.outcome, 'notes', c.notes) order by c.created_at), '[]') from public.calls c where c.applicant_id = p_client),
    'homes', (select coalesce(jsonb_agg(jsonb_build_object('at', d.created_at, 'address', d.address, 'status', d.status, 'viewing_at', d.viewing_at, 'move_in_on', d.move_in_on, 'why_ended', d.fell_through_reason, 'notes', d.notes) order by d.created_at), '[]') from public.deals d where d.applicant_id = p_client),
    'received', (select coalesce(jsonb_agg(jsonb_build_object('at', i.created_at, 'from', i.source_hint, 'words', i.raw_text, 'screenshot', i.image_path is not null) order by i.created_at), '[]') from public.inbox_items i where i.id = any(items)),
    'tasks', (select coalesce(jsonb_agg(jsonb_build_object('at', t.created_at, 'words', t.title, 'due_on', t.due_on, 'done_at', t.done_at) order by t.created_at), '[]') from public.tasks t where t.applicant_id = p_client),
    'emails', (select coalesce(jsonb_agg(jsonb_build_object('at', o.received_at, 'from', coalesce(o.from_name, o.from_address), 'subject', o.subject, 'words', o.snippet) order by o.received_at), '[]') from public.outlook_messages o where o.applicant_id = p_client),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('at', r.sent_at, 'address', r.property_address, 'words', r.message) order by r.sent_at), '[]') from public.requests r where p_client = any(r.client_ids)))
  into out;
  insert into public.audit_log (actor, action, table_name, record_id, client_id, note) values (auth.uid(), 'exported', 'applicants', p_client::text, p_client, 'Everything held about them');
  return out;
end $$;

select keel_guard();
