-- ════════════════════════════════════════════════════════════════════
-- Keel CRM v2: one person's data, taken out or erased (run after 0048)
--
--   keel_person_record(client)       everything Keel holds about one client, for when they ask for a copy.
--   keel_erase_client(client, why)   removes them everywhere: their record, timeline, notes, calls, Bin items, officers'
--                                    emails about them, requests that describe them, old backups and the old HELM leads.
--                                    A client who moved in, or whom a fee or incentive is recorded against, leaves the
--                                    money and the move behind under the name "Erased client", as accounts must be kept.
--                                    Answers with the screenshots to delete from the store, which only the app can do.
-- The owner only, both. Each use is a line in the audit log. Nothing is erased by running this file.
--
-- Backup: functions only; no rows change.
--
-- Rollback (Supabase SQL Editor):
--   drop function if exists keel_erase_client(uuid, text), keel_person_record(uuid), keel_person_items(uuid);
--
-- Idempotent; safe to re-run.
-- ════════════════════════════════════════════════════════════════════

-- The Bin items about one client: filed on them, from an email about them, or carrying their own phone or email
-- (not one that several clients share, such as a support worker's)
create or replace function keel_person_items(p_client uuid) returns uuid[]
language sql security definer stable set search_path = '' as $$
  with a as (select id, right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 9) as tel, lower(trim(coalesce(email, ''))) as mail from public.applicants),
  me as (select m.*,
      length(m.tel) = 9 and not exists (select 1 from a where a.tel = m.tel and a.id <> m.id) as own_tel,
      m.mail like '%@%' and not exists (select 1 from a where a.mail = m.mail and a.id <> m.id) as own_mail
    from a m where m.id = p_client)
  select coalesce(array_agg(distinct i.id), '{}') from public.inbox_items i, me
  where i.id in (select x.inbox_item_id from public.activities x where x.entity_type = 'applicant' and x.entity_id = p_client and x.inbox_item_id is not null
      union select o.inbox_item_id from public.outlook_messages o where o.applicant_id = p_client and o.inbox_item_id is not null)
    or (me.own_tel and right(regexp_replace(coalesce(i.extraction #>> '{applicant,phone}', ''), '\D', '', 'g'), 9) = me.tel)
    or (me.own_mail and lower(trim(coalesce(i.extraction #>> '{applicant,email}', ''))) = me.mail)
$$;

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
    'emails', (select coalesce(jsonb_agg(jsonb_build_object('at', o.received_at, 'from', coalesce(o.from_name, o.from_address), 'subject', o.subject, 'words', o.snippet) order by o.received_at), '[]') from public.outlook_messages o where o.applicant_id = p_client),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('at', r.sent_at, 'address', r.property_address, 'words', r.message) order by r.sent_at), '[]') from public.requests r where p_client = any(r.client_ids)))
  into out;
  insert into public.audit_log (actor, action, table_name, record_id, client_id, note) values (auth.uid(), 'exported', 'applicants', p_client::text, p_client, 'Everything held about them');
  return out;
end $$;

create or replace function keel_erase_client(p_client uuid, p_why text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  who public.applicants%rowtype;
  items uuid[]; images text[]; keep boolean; unique_name boolean;
  tel text; mail text; sets text; t record; n int; gone int := 0;
begin
  if not (public.is_keel_owner() and public.keel_allowed()) then raise exception 'Only the owner can erase a client'; end if;
  select * into who from public.applicants where id = p_client for update;
  if not found then raise exception 'Client not found'; end if;
  items := public.keel_person_items(p_client);
  select array_agg(i.image_path) into images from public.inbox_items i where i.id = any(items) and coalesce(i.image_path, '') <> '';
  tel := right(regexp_replace(coalesce(who.phone, ''), '\D', '', 'g'), 9);
  mail := lower(trim(coalesce(who.email, '')));
  if exists (select 1 from public.applicants a where a.id <> p_client and length(tel) = 9 and right(regexp_replace(coalesce(a.phone, ''), '\D', '', 'g'), 9) = tel) then tel := ''; end if;
  if exists (select 1 from public.applicants a where a.id <> p_client and mail <> '' and lower(trim(coalesce(a.email, ''))) = mail) then mail := ''; end if;
  unique_name := who.full_name ~ '\S{2,}\s+\S{2,}' and not exists (select 1 from public.applicants a where a.id <> p_client and lower(trim(a.full_name)) = lower(trim(who.full_name)));
  keep := exists (select 1 from public.receivables r where r.applicant_id = p_client) or exists (select 1 from public.placements p where p.applicant_id = p_client)
    or exists (select 1 from public.deals d where d.applicant_id = p_client and d.status = 'moved_in');

  -- what they sent and what was written about them
  delete from public.activities x where (x.entity_type = 'applicant' and x.entity_id = p_client) or x.inbox_item_id = any(items);
  update public.inbox_items i set status = 'discarded', raw_text = null, extraction = null, matches = null, source_hint = null, error = null where i.id = any(items);
  update public.outlook_messages o set subject = null, snippet = null where o.applicant_id = p_client or o.inbox_item_id = any(items);
  update public.requests r set message = 'Removed with the client''s details', outcome_note = null, client_ids = array_remove(r.client_ids, p_client) where p_client = any(r.client_ids);
  delete from public.calls c where c.applicant_id = p_client;
  delete from public.client_triage c where c.applicant_id = p_client;
  if unique_name then
    update public.activities x set body = regexp_replace(x.body, regexp_replace(trim(who.full_name), '([.*+?^${}()|\[\]\\])', '\\\1', 'g'), 'a client', 'gi')
      where strpos(lower(x.body), lower(trim(who.full_name))) > 0;
    update public.outlook_messages o set subject = null, snippet = null where strpos(lower(coalesce(o.subject, '') || ' ' || coalesce(o.snippet, '')), lower(trim(who.full_name))) > 0;
    update public.council_emails e set subject = null where strpos(lower(coalesce(e.subject, '')), lower(trim(who.full_name))) > 0;
  end if;

  if keep then
    -- accounts must be kept: the move and the money stay, the person goes
    delete from public.deals d where d.applicant_id = p_client and d.status <> 'moved_in'
      and not exists (select 1 from public.receivables r where r.deal_id = d.id) and not exists (select 1 from public.placements p where p.deal_id = d.id);
    update public.deals d set notes = null where d.applicant_id = p_client;
    update public.receivables r set notes = null where r.applicant_id = p_client;
    update public.placements p set notes = null where p.applicant_id = p_client;
    select string_agg(format('%I = null', c.column_name), ', ') into sets from information_schema.columns c
      where c.table_schema = 'public' and c.table_name = 'applicants' and c.is_nullable = 'YES' and c.is_generated = 'NEVER'
        and c.column_name not in ('council', 'source', 'tier', 'assigned_to', 'stage_changed_at');
    execute format('update public.applicants set %s, full_name = ''Erased client'', share_with_landlords = false where id = $1', sets) using p_client;
  else
    delete from public.applicants a where a.id = p_client;
  end if;

  -- copies taken before database updates, and the old HELM leads
  for t in select c.table_name, bool_or(c.column_name = 'applicant_id') as by_client from information_schema.columns c
           where c.table_schema = 'keel_backup' and (c.column_name = 'applicant_id' or (c.column_name = 'id' and c.table_name like 'applicants%')) group by 1 loop
    execute format('delete from keel_backup.%I where %I = $1', t.table_name, case when t.by_client then 'applicant_id' else 'id' end) using p_client;
    get diagnostics n = row_count; gone := gone + n;
  end loop;
  if to_regclass('public.leads') is not null and (length(tel) = 9 or mail <> '') then
    if to_regclass('public.activity_log') is not null then
      execute $q$delete from public.activity_log l using public.leads d where l.lead_id = d.id and ((length($1) = 9 and right(regexp_replace(coalesce(d.phone, ''), '\D', '', 'g'), 9) = $1) or ($2 <> '' and lower(trim(coalesce(d.email, ''))) = $2))$q$ using tel, mail;
    end if;
    if to_regclass('public.notifications') is not null then
      execute $q$delete from public.notifications l using public.leads d where l.lead_id = d.id and ((length($1) = 9 and right(regexp_replace(coalesce(d.phone, ''), '\D', '', 'g'), 9) = $1) or ($2 <> '' and lower(trim(coalesce(d.email, ''))) = $2))$q$ using tel, mail;
    end if;
    execute $q$delete from public.leads d where (length($1) = 9 and right(regexp_replace(coalesce(d.phone, ''), '\D', '', 'g'), 9) = $1) or ($2 <> '' and lower(trim(coalesce(d.email, ''))) = $2)$q$ using tel, mail;
  end if;

  -- the log keeps that it was done, never who they were
  insert into public.audit_log (actor, action, table_name, record_id, client_id, note) values (auth.uid(), 'erased', 'applicants', p_client::text, p_client, left(nullif(trim(p_why), ''), 200));
  return jsonb_build_object('kept_money', keep, 'images', coalesce(to_jsonb(images), '[]'::jsonb), 'bin_items', coalesce(array_length(items, 1), 0), 'backups', gone);
end $$;

revoke all on function keel_person_items(uuid), keel_person_record(uuid), keel_erase_client(uuid, text) from public;
do $$ begin
  revoke all on function keel_person_items(uuid), keel_person_record(uuid), keel_erase_client(uuid, text) from anon;
  revoke all on function keel_person_items(uuid) from authenticated;
end $$;
grant execute on function keel_person_record(uuid), keel_erase_client(uuid, text) to authenticated;
