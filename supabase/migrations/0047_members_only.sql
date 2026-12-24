-- ════════════════════════════════════════════════════════════════════
-- Keel CRM v2: only people on the team can open anything (run after 0046)
--
-- Until now any account that could sign in could read every client, because the rules only asked "signed in?". This
-- asks "on the team?" as well, on every table, so an account someone makes for themselves opens nothing.
--   team_members       who is on the team. access: member (sees and changes) or viewer (sees, changes nothing).
--                      active false: let go, and shut out straight away. Only the owner changes it, in Settings, Team.
--   keel_allowed()     the one question every table asks: on the team, and past the sign-in code when they have one.
--   keel_can_write()   the same, and not a viewer.
--   keel_guard()       puts the rule on every table. Run it again at the end of any later file that makes a table.
--   keel_door()        tells the app where the signed-in person stands (on the team, code still needed), nothing more.
--   keel_accounts()    the owner only: every account that exists, so one made in Supabase can be let in, or not.
--   keel_set_access()  the owner only: lets someone in as a member or a viewer, or shuts them out.
--
-- The rules already on each table stay as they are: these are "restrictive", so both must say yes.
-- Whoever has a Keel profile today goes on the team, so nobody is locked out. The owner always counts as on it.
-- Signed-out visitors lose table rights they had no use for (they could never see a row). The website's own two
-- functions are untouched.
--
-- Backup: a new table only; no existing rows change.
--
-- Rollback (Supabase SQL Editor):
--   do $$ declare r record; begin
--     for r in select schemaname, tablename, policyname from pg_policies where policyname like 'keel_guard_%' loop
--       execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
--     end loop; end $$;
--   drop function if exists keel_set_access(uuid, text), keel_accounts(), keel_door(), keel_guard(), keel_can_write(), keel_allowed();
--   drop table if exists team_members;
--   (then run 0013's next_invoice_no again)
--
-- Idempotent; safe to re-run.
-- ════════════════════════════════════════════════════════════════════

create table if not exists team_members (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  email       text,
  access      text not null default 'member' check (access in ('member', 'viewer')),
  active      boolean not null default true,
  invited_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table team_members enable row level security;
revoke all on team_members from anon, authenticated;
grant select on team_members to authenticated;
do $$ begin
  create policy team_members_read on team_members for select to authenticated using (true);
exception when duplicate_object then null; end $$;

-- Everyone who already has a profile, once: only while the team is still empty
insert into team_members (user_id, email)
select p.id, p.email from profiles p
where not exists (select 1 from team_members);

-- On the team, and past the code from their phone if they have set one up (or if the owner asks it of everyone)
create or replace function keel_allowed() returns boolean
language sql security definer stable set search_path = '' as $$
  select auth.uid() is not null
    and (exists (select 1 from public.team_members m where m.user_id = auth.uid() and m.active)
      or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner'))
    and (coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or (not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified')
        and not coalesce((select s.value #>> '{security,requireCode}' = 'true' from public.settings s where s.key = 'app'), false)))
$$;

create or replace function keel_can_write() returns boolean
language sql security definer stable set search_path = '' as $$
  select public.keel_allowed() and (
    exists (select 1 from public.team_members m where m.user_id = auth.uid() and m.active and m.access = 'member')
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner'))
$$;

-- The rule on every table in public. A viewer still keeps their own settings, name and this device's notifications.
create or replace function keel_guard() returns void
language plpgsql set search_path = '' as $$
declare t text; own text; cmd text;
begin
  for t in select c.relname from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity order by 1 loop
    execute format('drop policy if exists keel_guard_team on public.%I', t);
    execute format('create policy keel_guard_team on public.%I as restrictive for all to authenticated using ((select public.keel_allowed())) with check ((select public.keel_allowed()))', t);
    own := case t
      when 'settings' then ' or key = ''user:'' || (select auth.uid())::text'
      when 'profiles' then ' or id = (select auth.uid())'
      when 'push_subscriptions' then ' or user_id = (select auth.uid())'
      else '' end;
    foreach cmd in array array['insert', 'update', 'delete'] loop
      execute format('drop policy if exists %I on public.%I', 'keel_guard_' || cmd, t);
      execute format('create policy %I on public.%I as restrictive for %s to authenticated %s ((select public.keel_can_write())%s)',
        'keel_guard_' || cmd, t, cmd, case when cmd = 'insert' then 'with check' else 'using' end, own);
    end loop;
  end loop;
end $$;
select keel_guard();

-- Bin screenshots, the same: only the team
drop policy if exists keel_guard_team on storage.objects;
create policy keel_guard_team on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'bin' or (select public.keel_allowed())) with check (bucket_id <> 'bin' or (select public.keel_can_write()));

-- Signed-out visitors have no use for any table
revoke all on all tables in schema public from anon;

-- Invoice numbers: only someone who can change things takes the next one
create or replace function next_invoice_no(at_least bigint default 1) returns bigint
language plpgsql security definer set search_path = public as $$
declare n bigint;
begin
  if auth.uid() is not null and not keel_can_write() then raise exception 'You can look, but not raise invoices'; end if;
  n := nextval('invoice_no_seq');
  if n < at_least then
    perform setval('invoice_no_seq', at_least);
    n := at_least;
  end if;
  return n;
end $$;

-- Where the signed-in person stands: nothing about anyone else
create or replace function keel_door() returns jsonb
language sql security definer stable set search_path = '' as $$
  select jsonb_build_object(
    'team', public.keel_allowed() or exists (select 1 from public.team_members m where m.user_id = auth.uid() and m.active)
      or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner'),
    'allowed', public.keel_allowed(),
    'access', case when exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner') then 'owner'
      else (select m.access from public.team_members m where m.user_id = auth.uid() and m.active) end,
    'has_code', exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified'),
    'code_required', coalesce((select s.value #>> '{security,requireCode}' = 'true' from public.settings s where s.key = 'app'), false))
$$;

create or replace function keel_accounts() returns table (user_id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz, access text, active boolean, has_code boolean)
language plpgsql security definer stable set search_path = '' as $$
begin
  if not (public.is_keel_owner() and public.keel_allowed()) then raise exception 'Only the owner can see accounts'; end if;
  return query select u.id, u.email::text, u.created_at, u.last_sign_in_at,
      case when p.role = 'owner' then 'owner' else m.access end, coalesce(m.active, p.role = 'owner', false),
      exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status::text = 'verified')
    from auth.users u left join public.team_members m on m.user_id = u.id left join public.profiles p on p.id = u.id
    order by u.created_at;
end $$;

create or replace function keel_set_access(p_user uuid, p_access text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (public.is_keel_owner() and public.keel_allowed()) then raise exception 'Only the owner can change who is on the team'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own access'; end if;
  if p_access not in ('member', 'viewer', 'none') then raise exception 'Unknown access: %', p_access; end if;
  if not exists (select 1 from auth.users u where u.id = p_user) then raise exception 'No such account'; end if;
  insert into public.team_members (user_id, email, access, active, invited_by)
    select u.id, u.email, case when p_access = 'none' then 'member' else p_access end, p_access <> 'none', auth.uid() from auth.users u where u.id = p_user
  on conflict (user_id) do update set active = excluded.active, updated_at = now(),
    access = case when p_access = 'none' then public.team_members.access else excluded.access end;
end $$;

revoke all on function keel_allowed(), keel_can_write(), keel_guard(), keel_door(), keel_accounts(), keel_set_access(uuid, text), next_invoice_no(bigint) from public;
do $$ begin
  revoke all on function keel_allowed(), keel_can_write(), keel_guard(), keel_door(), keel_accounts(), keel_set_access(uuid, text), next_invoice_no(bigint) from anon;
  revoke all on function keel_guard() from authenticated;
end $$;
grant execute on function keel_allowed(), keel_can_write(), keel_door(), keel_accounts(), keel_set_access(uuid, text), next_invoice_no(bigint) to authenticated;
do $$ begin
  grant execute on function next_invoice_no(bigint) to service_role;
exception when undefined_object then null; end $$;
