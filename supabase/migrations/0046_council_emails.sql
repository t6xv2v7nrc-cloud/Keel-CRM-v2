-- ════════════════════════════════════════════════════════════════════
-- Keel CRM v2: emails to and from councils, from Outlook (run after 0045)
--
-- The Councils map shows how things stand with each council: who wrote last, who has gone quiet, who got the last
-- mailer and who answered it. For that Keel reads the headers of the connected person's emails with council addresses:
-- who, when and the subject. Never the email itself, and never an email with anyone who is not a council.
--   council_emails   one row per email and council address. direction: sent (to them, Cc or Bcc) or received (from
--                    them). kind: mailer (a property list went out), email, auto (an automatic reply) or bounce (it
--                    could not be delivered). thread ties a reply to the email it answers. link opens it in Outlook.
--
-- Backup: a new table only; no existing table changes, so nothing needs copying first.
--
-- Rollback (Supabase SQL Editor):
--   drop table if exists council_emails;
--
-- Row level security on, signed-in only; nothing here is reachable without signing in.
-- Idempotent; safe to re-run.
-- ════════════════════════════════════════════════════════════════════

create table if not exists council_emails (
  message_id  text not null,                  -- the email's internet message id: the same in every mailbox
  address     text not null,                  -- the council address, in lower case
  direction   text not null check (direction in ('sent', 'received')),
  name        text,
  at          timestamptz not null,
  subject     text,
  kind        text not null default 'email' check (kind in ('mailer', 'email', 'auto', 'bounce')),
  thread      text,
  link        text,
  mailbox     text,                           -- whose Outlook it was read from
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (message_id, address, direction)
);
create index if not exists council_emails_at_idx on council_emails (at desc);
create index if not exists council_emails_mailbox_idx on council_emails (mailbox, direction, at desc);

alter table council_emails enable row level security;
revoke all on council_emails from anon;
do $$ begin
  create policy auth_all_council_emails on council_emails for all to authenticated using (true) with check (true);
exception when duplicate_object then null; end $$;
