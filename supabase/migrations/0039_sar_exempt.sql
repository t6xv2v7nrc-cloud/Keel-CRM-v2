-- ════════════════════════════════════════════════════════════════════
-- Keel CRM v2: clients exempt from the shared accommodation rate (run after 0038)
--
-- Refinement spec item 1. An under-35 who is exempt from the shared accommodation rate (SAR) is paid the 1 bed LHA, so
-- 1 bed and studio stock fits them; until now only PIP, or a hostel or care-leaver mention in their notes, counted, and
-- an under-35 with a hostel exemption letter was never shown a home that fitted. The client record gains:
--   applicants.sar_exempt          true: exempt (paid the 1 bed rate); false: checked, not exempt; empty: not checked
--   applicants.sar_exempt_reason   hostel (3 months or more in a homeless hostel) | care_leaver (under 25) |
--                                  domestic_abuse | mappa | pip (PIP daily living) | other
-- Nothing is filled in here. Keel suggests it when their situation is a hostel or their notes mention an exemption,
-- and a person confirms it on Client details.
--
-- Backup: applicants as it was is copied to keel_backup.applicants_before_0039 first.
--
-- Rollback (Supabase SQL Editor):
--   alter table applicants drop column if exists sar_exempt, drop column if exists sar_exempt_reason;
--
-- Row level security stays as it is (signed-in only); nothing here is reachable without signing in.
-- Idempotent; safe to re-run.
-- ════════════════════════════════════════════════════════════════════

create schema if not exists keel_backup;
revoke all on schema keel_backup from public;
do $$ begin
  revoke all on schema keel_backup from anon, authenticated;
exception when undefined_object then null; end $$;
create table if not exists keel_backup.applicants_before_0039 as table public.applicants;

alter table applicants add column if not exists sar_exempt        boolean;
alter table applicants add column if not exists sar_exempt_reason text;

do $$ begin
  alter table applicants add constraint applicants_sar_exempt_reason_check check (sar_exempt_reason is null
    or sar_exempt_reason in ('hostel', 'care_leaver', 'domestic_abuse', 'mappa', 'pip', 'other'));
exception when duplicate_object then null; end $$;
