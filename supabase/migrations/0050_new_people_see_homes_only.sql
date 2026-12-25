-- ════════════════════════════════════════════════════════════════════
-- Keel CRM v2: new people see no clients and no figures (run after 0049)
--
-- 0047 let an invited co-worker see everything from the first minute. Now a new person starts on "homes only" (access
-- limited): they can read the homes that are available, through one function that hands over safe answers only, and
-- nothing else. Every table still asks keel_allowed(), which now says no to them: clients, timelines, the Bin, deals,
-- Finances, targets, officers, providers, team settings, the log. The owner opens more to them in Settings, Team.
--   keel_on_team()   on the team at any level, and past the sign-in code when they have one.
--   keel_allowed()   the same, and trusted with clients and figures (owner, member or viewer). What every table asks.
--   keel_homes()     the homes available now, for anyone on the team: no notes, supplier or fees. Homes marked not
--                    ready, confidential, not to be advertised or "do not place" are left out.
--
-- Backup: team_members is copied to keel_backup first. Nobody's access changes.
--
-- Rollback (Supabase SQL Editor): put anyone on homes only somewhere else first, then
--   update team_members set active = false, access = 'member' where access = 'limited';
--   alter table team_members drop constraint team_members_access_check;
--   alter table team_members add constraint team_members_access_check check (access in ('member', 'viewer'));
--   alter table team_members alter column access set default 'member';
--   (then run keel_allowed, keel_door and keel_set_access from 0047 again, and)
--   drop function if exists keel_homes(), keel_on_team();
-- ════════════════════════════════════════════════════════════════════

create schema if not exists keel_backup;
create table if not exists keel_backup.team_members_before_0050 as select * from team_members;

alter table team_members drop constraint if exists team_members_access_check;
alter table team_members add constraint team_members_access_check check (access in ('member', 'viewer', 'limited'));
alter table team_members alter column access set default 'limited';

create or replace function keel_on_team() returns boolean
language sql security definer stable set search_path = '' as $$
  select auth.uid() is not null
    and (exists (select 1 from public.team_members m where m.user_id = auth.uid() and m.active)
      or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner'))
    and (coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or (not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified')
        and not coalesce((select s.value #>> '{security,requireCode}' = 'true' from public.settings s where s.key = 'app'), false)))
$$;

-- Named, not "anything but limited": a level added one day opens nothing until it is added here
create or replace function keel_allowed() returns boolean
language sql security definer stable set search_path = '' as $$
  select public.keel_on_team()
    and (exists (select 1 from public.team_members m where m.user_id = auth.uid() and m.active and m.access in ('member', 'viewer'))
      or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner'))
$$;

create or replace function keel_door() returns jsonb
language sql security definer stable set search_path = '' as $$
  select jsonb_build_object(
    'team', exists (select 1 from public.team_members m where m.user_id = auth.uid() and m.active)
      or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner'),
    'allowed', public.keel_on_team(),
    'access', case when exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner') then 'owner'
      else (select m.access from public.team_members m where m.user_id = auth.uid() and m.active) end,
    'has_code', exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified'),
    'code_required', coalesce((select s.value #>> '{security,requireCode}' = 'true' from public.settings s where s.key = 'app'), false))
$$;

create or replace function keel_set_access(p_user uuid, p_access text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (public.is_keel_owner() and public.keel_allowed()) then raise exception 'Only the owner can change who is on the team'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own access'; end if;
  if p_access not in ('member', 'viewer', 'limited', 'none') then raise exception 'Unknown access: %', p_access; end if;
  if not exists (select 1 from auth.users u where u.id = p_user) then raise exception 'No such account'; end if;
  insert into public.team_members (user_id, email, access, active, invited_by)
    select u.id, u.email, case when p_access = 'none' then 'limited' else p_access end, p_access <> 'none', auth.uid() from auth.users u where u.id = p_user
  on conflict (user_id) do update set active = excluded.active, updated_at = now(),
    access = case when p_access = 'none' then public.team_members.access else excluded.access end;
end $$;

create or replace function keel_homes() returns table (
  id uuid, address text, postcode text, area text, borough text, property_type text, accommodation_type text, bedrooms int,
  rent_pcm numeric, rent_text text, bills text, bills_included text[], bills_status text, furnished text, floor int, lift boolean,
  available_from date, media_url text, photo_urls text[], confirmed_on date)
language sql security definer stable set search_path = '' as $$
  select p.id, p.address_line, p.postcode, p.area, p.borough, p.property_type, p.accommodation_type, p.bedrooms,
    p.rent_pcm, p.rent_text, p.bills, p.bills_included, p.bills_status, p.furnished, p.floor, p.lift,
    p.available_from, p.media_url, p.photo_urls, p.availability_confirmed_at::date
  from public.properties p
  where (select public.keel_on_team()) and p.status = 'void' and p.not_ready_at is null
    and coalesce(p.notes, '') !~* '\mconfidential\M|\mDV\M|\mdomestic (abuse|violence)\M|\mnot (to )?be advertised\M|\m(do not|don''t|never) advertise\M|\mdo not place\M'
  order by p.borough nulls last, p.rent_pcm nulls last
$$;

revoke all on function keel_on_team(), keel_homes() from public;
do $$ begin
  revoke all on function keel_on_team(), keel_homes() from anon;
exception when undefined_object then null; end $$;
grant execute on function keel_on_team(), keel_homes() to authenticated;
