-- ════════════════════════════════════════════════════════════════════
-- Keel CRM v2: a colour and an office for each provider (run after 0054)
--
-- Each provider gets its own colour, used for its homes on the map and wherever its name shows, and can have its office's
-- address, so the office shows on the map too.
--
-- What changes:
--   providers.colour           a colour as #RRGGBB. Filled in once for every provider that has none: the ones with the
--                              most available homes first, each with a colour nobody else has. Changed in Settings, Providers.
--   providers.office_address   where their office is, in words. Left empty.
--   providers.office_postcode  its postcode, which is what places it on the map. Left empty.
--
-- Backup: providers are copied into keel_backup.providers_before_0055 first (signed-in people cannot read it).
--
-- Rollback (Supabase SQL Editor):
--   alter table providers drop column if exists colour, drop column if exists office_address, drop column if exists office_postcode;
--
-- Idempotent; safe to re-run: a colour already set is never changed.
-- ════════════════════════════════════════════════════════════════════

create schema if not exists keel_backup;
create table if not exists keel_backup.providers_before_0055 as table providers;

alter table providers add column if not exists colour text;
alter table providers add column if not exists office_address text;
alter table providers add column if not exists office_postcode text;

do $$ begin
  alter table providers add constraint providers_colour_check check (colour is null or colour ~ '^#[0-9A-Fa-f]{6}$');
exception when duplicate_object then null; end $$;

comment on column providers.colour is 'The provider''s own colour on the map, #RRGGBB (0055)';
comment on column providers.office_address is 'Where the provider''s office is (0055)';
comment on column providers.office_postcode is 'The office''s postcode: places it on the map (0055)';

-- The same colours in the same order as src/lib/providerColours.ts (scripts/test-provider-colours.ts checks the two agree)
with spare as (
  select c.hex, row_number() over (order by c.n) as k
  from (values
    (1, '#046FC7'), (2, '#C8368F'), (3, '#1D8350'), (4, '#8B3E09'), (5, '#753597'), (6, '#344551'),
    (7, '#7B50FC'), (8, '#012ECC'), (9, '#8E3646'), (10, '#667815'), (11, '#0E7F93'), (12, '#5C3A02')
  ) as c(n, hex)
  where not exists (select 1 from providers p where upper(p.colour) = c.hex)
), wanting as (
  select p.id, row_number() over (order by p.active desc, (
    select count(*) from properties x
    where x.status = 'void' and (x.provider_id = p.id or (x.provider_id is null and upper(trim(x.source_tag)) = upper(trim(p.tag))))
  ) desc, p.tag) as k
  from providers p where p.colour is null
)
update providers p set colour = s.hex from wanting w join spare s on s.k = w.k where p.id = w.id;
