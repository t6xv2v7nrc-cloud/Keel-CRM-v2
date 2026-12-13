-- ════════════════════════════════════════════════════════════════════
-- Keel CRM v2: four more things a tier can test (run after 0040)
--
-- Refinement spec item 4. The tier rules could not see the most valuable leads. A tier condition can now also test:
--   officerReferral   sent by a housing officer (officer details on the client, or source officer)
--   incentive         their council's scheme pays an incentive (council_schemes with a maximum incentive)
--   sarExempt         exempt from the shared rate (PIP, or applicants.sar_exempt, 0039)
--   ageBand           under_35 or 35_plus, from the date of birth, else the age band recorded
-- The database works tiers out exactly as src/lib/tiering.ts does (0029); this replaces keel_tier_field with the
-- longer list. Team settings, Tier logic, has Use the suggested tiers, which uses them. Saving a council scheme now
-- works out again the tiers of clients not set by hand (each change on their timeline), as their incentive may change.
-- If the saved tier rules already use them (Use the suggested tiers saved before this was run), the tiers of clients not
-- set by hand are worked out again once at the end, each change on their timeline; otherwise nothing changes.
--
-- Backup: applicants as it was is copied to keel_backup.applicants_before_0041 first (the once-off re-tier at the end
-- can change tiers).
--
-- Rollback (Supabase SQL Editor): run 0029_tier_trigger.sql's keel_tier_field again, and
--   drop trigger if exists council_schemes_retier on council_schemes;
--   drop function if exists keel_retier_after_schemes();
--
-- Row level security stays as it is; nobody signed out can run these functions.
-- Idempotent; safe to re-run.
-- ════════════════════════════════════════════════════════════════════

-- ── What a condition tests (FIELDS in src/lib/tiering.ts) ──
create schema if not exists keel_backup;
revoke all on schema keel_backup from public;
do $$ begin
  revoke all on schema keel_backup from anon, authenticated;
exception when undefined_object then null; end $$;
create table if not exists keel_backup.applicants_before_0041 as table public.applicants;

create or replace function public.keel_tier_field(a public.applicants, field text) returns text
language sql stable set search_path = public as $fn$
  select case field
    when 'household' then coalesce(nullif(a.household_type, ''),
      case when coalesce(a.children, 0) > 0 then 'family' when coalesce(a.adults, 0) >= 2 then 'couple' end)
    when 'uc' then case when a.on_uc is true or coalesce(a.benefit_type, '') ~* '\m(uc|universal credit)\M' then 'true' else a.on_uc::text end
    when 'pip' then case when a.pip is true or coalesce(a.benefit_type, '') ~* '\mpip\M' then 'true' else a.pip::text end
    when 'lcwra' then case when a.lcwra is true or coalesce(a.benefit_type, '') ~* '\mlcwra\M' then 'true' else a.lcwra::text end
    when 'hb' then case when coalesce(a.benefit_type, '') ~* '\m(hb|housing benefit)\M' then 'true' end
    when 'councilRegistered' then a.council_registered::text
    when 'consent' then a.consent::text
    when 'work' then nullif(a.work_status, '')
    when 'urgency' then nullif(a.urgency, '')
    when 'council' then public.keel_canonical_borough(coalesce(nullif(a.council, ''), a.referring_borough))
    when 'children' then a.children::text
    when 'adults' then a.adults::text
    when 'budget' then a.budget_pcm::text
    when 'officerReferral' then case when coalesce(trim(a.officer_name), '') <> '' or coalesce(trim(a.officer_email), '') <> ''
      or coalesce(trim(a.officer_phone), '') <> '' or a.source = 'officer' then 'true' else 'false' end
    when 'incentive' then (
      select case when x.c is null then null
        when exists (select 1 from public.council_schemes s
                     where coalesce(s.max_incentive, 0) > 0 and public.keel_canonical_borough(s.council) = x.c) then 'true'
        else 'false' end
      from (select public.keel_canonical_borough(coalesce(nullif(a.council, ''), a.referring_borough)) as c) x)
    when 'sarExempt' then case when a.pip is true or coalesce(a.benefit_type, '') ~* '\mpip\M' then 'true' else a.sar_exempt::text end
    when 'ageBand' then case
      when a.date_of_birth is not null then case when a.date_of_birth > (current_date - interval '35 years') then 'under_35' else '35_plus' end
      else nullif(a.age_band, '') end
  end
$fn$;

-- ── Saving a council scheme: tiers that test an incentive may move ──
create or replace function public.keel_retier_after_schemes() returns trigger
language plpgsql set search_path = public as $fn$
declare
  logic jsonb := public.keel_tier_logic();
begin
  -- only when the saved rules test it
  if position('"incentive"' in logic::text) = 0 then return null; end if;
  with calc as (
    select a.id, a.tier as was, public.keel_tier_for(a, logic) as now_tier
    from public.applicants a where not coalesce(a.tier_locked, false)
  ), moved as (
    select * from calc where was is distinct from now_tier
  ), done as (
    update public.applicants a set tier = m.now_tier from moved m where a.id = m.id returning a.id
  )
  insert into public.activities (entity_type, entity_id, kind, body)
  select 'applicant', m.id, 'updated',
    'Tier worked out again after a council scheme changed: '
      || coalesce(nullif(trim(logic->'tiers'->(m.was - 1)->>'label'), ''), case when m.was is null then 'none' else 'Tier ' || m.was end)
      || ' to ' || coalesce(nullif(trim(logic->'tiers'->(m.now_tier - 1)->>'label'), ''), 'Tier ' || m.now_tier)
  from moved m where m.id in (select id from done);
  return null;
end
$fn$;
drop trigger if exists council_schemes_retier on public.council_schemes;
create trigger council_schemes_retier after insert or update or delete on public.council_schemes
  for each statement execute function public.keel_retier_after_schemes();

revoke all on function public.keel_tier_field(public.applicants, text) from public, anon;
revoke all on function public.keel_retier_after_schemes() from public, anon;
grant execute on function public.keel_tier_field(public.applicants, text) to authenticated;
grant execute on function public.keel_retier_after_schemes() to authenticated;

-- ── Once: rules saved before this ran that test the new fields (the database could not see them until now) ──
with logic as (select public.keel_tier_logic() as l),
calc as (
  select a.id, a.tier as was, public.keel_tier_for(a, logic.l) as now_tier, logic.l
  from public.applicants a, logic
  where not coalesce(a.tier_locked, false)
    and logic.l::text ~ '"(officerReferral|incentive|sarExempt|ageBand)"'
), moved as (
  select * from calc where was is distinct from now_tier
), done as (
  update public.applicants a set tier = m.now_tier from moved m where a.id = m.id returning a.id
)
insert into public.activities (entity_type, entity_id, kind, body)
select 'applicant', m.id, 'updated',
  'Tier worked out again with the new tier conditions (0041): '
    || coalesce(nullif(trim(m.l->'tiers'->(m.was - 1)->>'label'), ''), case when m.was is null then 'none' else 'Tier ' || m.was end)
    || ' to ' || coalesce(nullif(trim(m.l->'tiers'->(m.now_tier - 1)->>'label'), ''), 'Tier ' || m.now_tier)
from moved m where m.id in (select id from done);
