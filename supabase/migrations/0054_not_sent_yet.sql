-- ════════════════════════════════════════════════════════════════════
-- Keel CRM v2: "Not sent yet" on Progress (run after 0053)
--
-- A home added to a client by hand could only be saved as "Sent" or "Interested", so Keel said it had been sent when it
-- had not. This lets a deal be saved as 'added': chosen for them, not sent. Sending it moves it on to 'sent'.
--
-- What changes:
--   deals.status        also takes 'added'. Nothing already there changes.
--   merge_applicants()  the same merge as before (0051), which now knows 'added' comes before 'sent' when both clients
--                       had the same home.
--
-- Backup: no rows change; deals are copied into keel_backup.deals_before_0054 all the same (signed-in people cannot read it).
--
-- Rollback (Supabase SQL Editor):
--   update deals set status = 'sent' where status = 'added';
--   alter table deals drop constraint deals_status_check;
--   alter table deals add constraint deals_status_check check (status in
--     ('sent', 'interested', 'viewing', 'viewed', 'offered', 'accepted', 'moved_in', 'fell_through'));
--   (merge_applicants can stay as it is: it works the same without 'added')
--
-- Idempotent; safe to re-run.
-- ════════════════════════════════════════════════════════════════════

create schema if not exists keel_backup;
create table if not exists keel_backup.deals_before_0054 as table deals;

alter table deals drop constraint if exists deals_status_check;
alter table deals add constraint deals_status_check check (status in
  ('added', 'sent', 'interested', 'viewing', 'viewed', 'offered', 'accepted', 'moved_in', 'fell_through'));

-- the order of the steps inside the merge, with the new one in its place; everything else in it stays word for word
do $$
declare src text := pg_get_functiondef('public.merge_applicants(uuid, uuid)'::regprocedure);
begin
  if position('''added''' in src) = 0 then
    if position('array[''fell_through'', ''sent'',' in src) = 0 then raise exception 'merge_applicants is not the one from 0051: check it first'; end if;
    execute replace(src, 'array[''fell_through'', ''sent'',', 'array[''fell_through'', ''added'', ''sent'',');
  end if;
end $$;
