-- ════════════════════════════════════════════════════════════════════
-- Keel CRM v2: a merge can be undone (run after 0050)
--
-- Until now merging two records of the same client deleted one for good. Now:
--   client_merges        one row per merge: both records as they were, and which calls, homes, fees, requests, emails and
--                        timeline lines moved. Only the owner can read it. Nobody can write it through the app.
--   merge_applicants()   the same merge as before (0014), which now keeps that row first. It also moves emails filed on
--                        the client, and anything a later table hangs on a client, and keeps the newer last contact and
--                        last message.
--   keel_undo_merge()    the owner only, for 30 days: brings the removed record back, moves its things back, and puts the
--                        kept record's answers back unless someone has changed them since.
--   After 30 days the copies are cleared (at the next merge, and by the machine). Erasing or deleting a client clears
--   any copy of them, and of the records merged into them, straight away.
--
-- Backup: a new table only; no existing rows change.
--
-- Rollback (Supabase SQL Editor):
--   drop trigger if exists keel_forget_merges on applicants; drop trigger if exists keel_forget_merges on audit_log;
--   drop function if exists keel_undo_merge(uuid), keel_clear_old_merges(), keel_forget_merges(uuid), keel_on_client_gone(), keel_on_client_erased();
--   drop table if exists client_merges;
--   (then run 0014 and 0044 again, for the merge as it was)
--
-- Idempotent; safe to re-run.
-- ════════════════════════════════════════════════════════════════════

create table if not exists client_merges (
  id           uuid primary key default gen_random_uuid(),
  kept_id      uuid not null,
  gone_id      uuid not null,
  gone_name    text,
  merged_at    timestamptz not null default now(),
  merged_by    uuid default auth.uid(),
  kept_before  jsonb,        -- the kept record before the merge, and after it
  kept_after   jsonb,
  gone         jsonb,        -- the removed record, whole
  moved        jsonb,        -- {"calls": [ids], "deals": [ids], ...} that moved to the kept record
  requests     jsonb,        -- [{"id", "client_ids"}] as they were
  dropped      jsonb,        -- homes both were going for: the one that had got less far, whole
  links        jsonb,        -- [{"t", "id", "deal_id"}] fees and sign-ups that pointed at a dropped home
  undone_at    timestamptz,
  undone_by    uuid
);
create index if not exists client_merges_kept_idx on client_merges (kept_id, merged_at desc);
alter table client_merges enable row level security;
revoke all on client_merges from anon, authenticated;
grant select on client_merges to authenticated;
do $$ begin
  create policy client_merges_owner on client_merges for select to authenticated using ((select is_keel_owner()));
exception when duplicate_object then null; end $$;

-- Copies older than 30 days: the details go, the bare note of what was merged into what stays (erasing needs it)
create or replace function keel_clear_old_merges() returns void
language sql security definer set search_path = '' as $$
  update public.client_merges set kept_before = null, kept_after = null, gone = null, gone_name = null, moved = null, requests = null, dropped = null, links = null
  where gone is not null and (merged_at < now() - interval '30 days' or undone_at is not null)
$$;

-- Everything kept about a client and the records merged into them, gone: used when they are erased or deleted
create or replace function keel_forget_merges(p_client uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare ids uuid[]; t record;
begin
  with recursive one as (
    select p_client as id
    union select m.gone_id from public.client_merges m join one on m.kept_id = one.id where m.undone_at is null)
  select array_agg(one.id) into ids from one;
  if not exists (select 1 from public.client_merges m where m.kept_id = any(ids) or m.gone_id = any(ids)) then return; end if;
  -- copies taken before database updates still hold the merged records under their own ids
  for t in select c.table_name, bool_or(c.column_name = 'applicant_id') as by_client from information_schema.columns c
           where c.table_schema = 'keel_backup' and (c.column_name = 'applicant_id' or (c.column_name = 'id' and c.table_name like 'applicants%')) group by 1 loop
    execute format('delete from keel_backup.%I where %I = any($1)', t.table_name, case when t.by_client then 'applicant_id' else 'id' end) using ids;
  end loop;
  delete from public.client_merges m where m.kept_id = any(ids) or m.gone_id = any(ids);
end $$;

create or replace function keel_on_client_gone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- the merge itself deletes a record: that copy is the one to keep
  if coalesce(current_setting('keel.merging', true), '') <> '1' then perform public.keel_forget_merges(old.id); end if;
  return null;
end $$;
drop trigger if exists keel_forget_merges on applicants;
create trigger keel_forget_merges after delete on applicants for each row execute function keel_on_client_gone();

-- A client erased but whose money stays on file (0049) is not deleted: the log line saying "erased" is the sign
create or replace function keel_on_client_erased() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.client_id is not null then perform public.keel_forget_merges(new.client_id); end if;
  return null;
end $$;
drop trigger if exists keel_forget_merges on audit_log;
create trigger keel_forget_merges after insert on audit_log for each row when (new.action = 'erased') execute function keel_on_client_erased();

-- Anyone who can change things (or the SQL editor), never a look-only person, a stranger or a signed-out visitor
create or replace function merge_applicants(keep uuid, gone uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  col text; t record; ids jsonb;
  order_of text[] := array['lost', 'lead', 'referred', 'viewing', 'offer', 'placed', 'fee_invoiced', 'fee_paid'];
  steps text[] := array['fell_through', 'sent', 'interested', 'viewing', 'viewed', 'offered', 'accepted', 'moved_in'];
  k applicants%rowtype;
  g applicants%rowtype;
  v_moved jsonb := '{}'; v_requests jsonb; v_dropped jsonb; v_links jsonb; drop_ids uuid[]; v_merge uuid;
begin
  if keep = gone then return; end if;
  if not (public.keel_can_write() or (auth.uid() is null and coalesce(current_setting('role', true), 'none') in ('none', 'postgres', ''))) then
    raise exception 'You can look, but not merge clients';
  end if;
  select * into k from applicants where id = keep for update;
  select * into g from applicants where id = gone for update;
  if k.id is null or g.id is null then raise exception 'Client not found'; end if;
  perform public.keel_clear_old_merges();
  perform set_config('keel.merging', '1', true);

  -- a property both were going for: keep whichever got further
  select array_agg(d.id) into drop_ids from deals d join deals d2 on d2.address = d.address and d2.id <> d.id
    where (d.applicant_id = keep and d2.applicant_id = gone and array_position(steps, d2.status::text) > array_position(steps, d.status::text))
       or (d.applicant_id = gone and d2.applicant_id = keep and array_position(steps, d.status::text) <= array_position(steps, d2.status::text));
  select coalesce(jsonb_agg(to_jsonb(d)), '[]') into v_dropped from deals d where d.id = any(drop_ids);
  select coalesce(jsonb_agg(x.j), '[]') into v_links from (
    select jsonb_build_object('t', 'receivables', 'id', r.id, 'deal_id', r.deal_id) as j from receivables r where r.deal_id = any(drop_ids)
    union all select jsonb_build_object('t', 'placements', 'id', p.id, 'deal_id', p.deal_id) from placements p where p.deal_id = any(drop_ids)) x;
  delete from deals d where d.id = any(drop_ids);

  -- everything that hangs on a client: every table with a link to one and an id of its own, so later tables are covered
  for t in
    select c.conrelid::regclass as tbl, cl.relname as name, a.attname as col
    from pg_constraint c join pg_class cl on cl.oid = c.conrelid join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'public.applicants'::regclass and array_length(c.conkey, 1) = 1
      and exists (select 1 from pg_attribute i where i.attrelid = c.conrelid and i.attname = 'id' and not i.attisdropped)
  loop
    execute format('with m as (update %s set %I = $1 where %I = $2 returning id) select coalesce(jsonb_agg(m.id), ''[]'') from m', t.tbl, t.col, t.col) into ids using keep, gone;
    v_moved := v_moved || jsonb_build_object(t.name || '.' || t.col, ids);
  end loop;
  with m as (update activities set entity_id = keep where entity_type = 'applicant' and entity_id = gone returning id)
    select v_moved || jsonb_build_object('activities.entity_id', coalesce(jsonb_agg(m.id), '[]')) into v_moved from m;
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'client_ids', to_jsonb(r.client_ids))), '[]') into v_requests from requests r where gone = any(r.client_ids);
  update requests set client_ids = array(select distinct x from unnest(array_replace(client_ids, gone, keep)) x where x is not null) where gone = any(client_ids);

  -- fill in whatever the kept client is missing (every column, so later additions are covered too)
  for col in
    select column_name from information_schema.columns
    where table_schema = 'public' and table_name = 'applicants' and is_generated = 'NEVER'
      and column_name not in ('id', 'full_name', 'stage', 'notes', 'created_at', 'updated_at', 'stage_changed_at')
  loop
    execute format(
      'update applicants k set %1$I = g.%1$I from applicants g where k.id = $1 and g.id = $2 and k.%1$I is null and g.%1$I is not null', col)
      using keep, gone;
  end loop;
  update applicants set
    notes = case
      when coalesce(g.notes, '') = '' or g.notes = k.notes then k.notes
      when coalesce(k.notes, '') = '' then g.notes
      else k.notes || E'\n\n' || g.notes end,
    stage = case
      when array_position(order_of, g.stage::text) > array_position(order_of, k.stage::text) then g.stage
      else k.stage end,
    last_contact_at = greatest(k.last_contact_at, g.last_contact_at),
    last_inbound_at = greatest(k.last_inbound_at, g.last_inbound_at)
  where id = keep;

  delete from applicants where id = gone;
  insert into client_merges (kept_id, gone_id, gone_name, kept_before, kept_after, gone, moved, requests, dropped, links)
    select keep, gone, g.full_name, to_jsonb(k), to_jsonb(a), to_jsonb(g), v_moved, v_requests, v_dropped, v_links from applicants a where a.id = keep
    returning id into v_merge;
  insert into activities (entity_type, entity_id, kind, body)
    values ('applicant', keep, 'updated', 'Merged ' || g.full_name || '''s duplicate record into this one');
  if to_regclass('public.audit_log') is not null then
    insert into audit_log (actor, action, table_name, record_id, client_id, note) values (auth.uid(), 'changed', 'client_merges', v_merge::text, keep, 'Merged a duplicate into them');
  end if;
  perform set_config('keel.merging', '', true);
end $$;

create or replace function keel_undo_merge(p_merge uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  m client_merges%rowtype;
  now_row jsonb; patch jsonb; sets text; key text; r jsonb; tbl text; col text;
begin
  if not (public.is_keel_owner() and public.keel_allowed()) then raise exception 'Only the owner can undo a merge'; end if;
  select * into m from client_merges where id = p_merge for update;
  if not found then raise exception 'That merge is not on file'; end if;
  if m.undone_at is not null then raise exception 'That merge has already been undone'; end if;
  if m.gone is null or m.merged_at < now() - interval '30 days' then raise exception 'A merge can be undone for 30 days, and that has passed'; end if;
  if exists (select 1 from client_merges x where x.undone_at is null and x.merged_at > m.merged_at and (x.kept_id = m.kept_id or x.gone_id = m.kept_id)) then
    raise exception 'There is a newer merge on this client: undo that one first';
  end if;
  if not exists (select 1 from applicants a where a.id = m.kept_id) then raise exception 'The client it was merged into is no longer in Keel'; end if;
  if exists (select 1 from applicants a where a.id = m.gone_id) then raise exception 'That record is already back'; end if;

  -- the removed record, as it was
  insert into applicants select * from jsonb_populate_record(null::applicants, m.gone);

  -- its things, back where they were (only those still on the kept record)
  for key in select jsonb_object_keys(m.moved) loop
    tbl := split_part(key, '.', 1); col := split_part(key, '.', 2);
    if to_regclass('public.' || quote_ident(tbl)) is null then continue; end if;
    execute format('update public.%I set %I = $1 where %I = $2 and id::text in (select jsonb_array_elements_text($3))', tbl, col, col) using m.gone_id, m.kept_id, m.moved -> key;
  end loop;
  insert into deals select d.* from jsonb_array_elements(m.dropped) j, lateral jsonb_populate_record(null::deals, j) d on conflict do nothing;
  for r in select * from jsonb_array_elements(m.links) loop
    execute format('update public.%I set deal_id = $1 where id = $2 and deal_id is null', r ->> 't') using (r ->> 'deal_id')::uuid, (r ->> 'id')::uuid;
  end loop;
  for r in select * from jsonb_array_elements(m.requests) loop
    update requests q set client_ids = array(
      select distinct x from unnest(q.client_ids || m.gone_id) x
      where x <> m.kept_id or (r -> 'client_ids') ? m.kept_id::text)
    where q.id = (r ->> 'id')::uuid;
  end loop;

  -- the kept record's answers, back to before; anything changed since the merge stays as it is now
  select to_jsonb(a) into now_row from applicants a where a.id = m.kept_id;
  select jsonb_object_agg(e.key, e.value) into patch from jsonb_each(m.kept_before) e
    where e.key not in ('id', 'created_at', 'updated_at') and e.value is distinct from m.kept_after -> e.key and now_row -> e.key is not distinct from m.kept_after -> e.key;
  if patch is not null then
    select string_agg(format('%1$I = p.%1$I', x), ', ') into sets from jsonb_object_keys(patch) x;
    execute format('update applicants a set %s from jsonb_populate_record(null::applicants, $1) p where a.id = $2', sets) using patch, m.kept_id;
  end if;

  update client_merges set undone_at = now(), undone_by = auth.uid() where id = m.id;
  insert into activities (entity_type, entity_id, kind, body) values
    ('applicant', m.kept_id, 'updated', 'Merge undone: ' || coalesce(m.gone_name, 'the other record') || ' has their own record again'),
    ('applicant', m.gone_id, 'updated', 'Merge undone: this record is back as it was');
  insert into audit_log (actor, action, table_name, record_id, client_id, note) values (auth.uid(), 'changed', 'client_merges', m.id::text, m.kept_id, 'Undid a merge');
  perform public.keel_clear_old_merges();
  return m.gone_id;
end $$;

revoke all on function merge_applicants(uuid, uuid), keel_undo_merge(uuid), keel_clear_old_merges(), keel_forget_merges(uuid), keel_on_client_gone(), keel_on_client_erased() from public;
do $$ begin
  revoke all on function merge_applicants(uuid, uuid), keel_undo_merge(uuid), keel_clear_old_merges(), keel_forget_merges(uuid), keel_on_client_gone(), keel_on_client_erased() from anon;
  revoke all on function keel_clear_old_merges(), keel_forget_merges(uuid), keel_on_client_gone(), keel_on_client_erased() from authenticated;
end $$;
grant execute on function merge_applicants(uuid, uuid), keel_undo_merge(uuid) to authenticated;
do $$ begin grant execute on function keel_clear_old_merges() to service_role; exception when undefined_object then null; end $$;

select keel_guard();
