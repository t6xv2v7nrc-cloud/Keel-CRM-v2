-- ════════════════════════════════════════════════════════════════════
-- Keel CRM v2: WhatsApp outreach and its result on each client (run after 0042)
--
-- Refinement spec item 7. What came of messaging a client was never written back. Two new columns:
--   applicants.last_outreach_at   when Keel last messaged them on WhatsApp (set by every WhatsApp send from Keel, or
--                                 by marking it on the client's page or the Pipeline)
--   applicants.outreach_status    sent, replied, no_reply, not_on_whatsapp or ai_locked
-- A message from them in the Bin, or a call from them, marks it replied. Sent with no reply for the days in Team
-- settings (Outreach) reads as No reply; once Move to Lost after is set there, clients still with no reply after that
-- many days move to Lost by themselves each morning, each with a line on their timeline (netlify/functions/outreach-lost.ts).
-- Nothing is filled in here: outreach counts from the first message after this is run, so nobody moves to Lost from it.
--
-- Backup: applicants as it was is copied to keel_backup.applicants_before_0043 first.
--
-- Rollback (Supabase SQL Editor):
--   alter table applicants drop constraint if exists applicants_outreach_status_check;
--   alter table applicants drop column if exists last_outreach_at, drop column if exists outreach_status;
--
-- Row level security stays as it is (signed-in only); nothing here is reachable without signing in.
-- Idempotent; safe to re-run.
-- ════════════════════════════════════════════════════════════════════

create schema if not exists keel_backup;
revoke all on schema keel_backup from public;
do $$ begin
  revoke all on schema keel_backup from anon, authenticated;
exception when undefined_object then null; end $$;
create table if not exists keel_backup.applicants_before_0043 as table public.applicants;

alter table applicants add column if not exists last_outreach_at timestamptz;
alter table applicants add column if not exists outreach_status  text;

alter table applicants drop constraint if exists applicants_outreach_status_check;
alter table applicants add constraint applicants_outreach_status_check
  check (outreach_status is null or outreach_status in ('sent', 'replied', 'no_reply', 'not_on_whatsapp', 'ai_locked'));
