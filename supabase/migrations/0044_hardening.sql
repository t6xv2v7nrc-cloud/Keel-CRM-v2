-- ════════════════════════════════════════════════════════════════════
-- Keel CRM v2: tighten what the database's own checks flagged (run after 0043)
--
-- Supabase's security advisor flagged four functions with no fixed search path, and three that anyone with the
-- app's public key could call without signing in (merge_applicants, match_applicants, match_contacts). None of them
-- could reach a row without signing in (row level security still applied), but nothing signed out should call them.
--   set_updated_at, update_updated_at (HELM's), match_applicants, match_contacts: search path fixed to public
--   merge_applicants, match_applicants, match_contacts: signed-in only
-- website_available_homes (the keellettings.com availability list, not made here) is left as it is.
--
-- Backup: none needed. No table's rows change; only function settings and who may call them.
--
-- Rollback (Supabase SQL Editor):
--   grant execute on function merge_applicants(uuid, uuid), match_applicants(text, real), match_contacts(text, real) to anon;
--   alter function set_updated_at() reset search_path;  (and the same for the other three)
--
-- Row level security stays as it is. Idempotent; safe to re-run.
-- ════════════════════════════════════════════════════════════════════

do $$
declare f text;
begin
  foreach f in array array['public.set_updated_at()', 'public.update_updated_at()',
                           'public.match_applicants(text, real)', 'public.match_contacts(text, real)'] loop
    if to_regprocedure(f) is not null then
      execute format('alter function %s set search_path = public, pg_temp', f);
    end if;
  end loop;
  foreach f in array array['public.merge_applicants(uuid, uuid)', 'public.match_applicants(text, real)',
                           'public.match_contacts(text, real)'] loop
    if to_regprocedure(f) is not null then
      execute format('revoke all on function %s from public, anon', f);
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;
