// Checks the database files: runs every migration in order, twice (they must be safe to re-run), against an
// in-memory Postgres with Supabase's auth and storage stubbed, then checks what the database functions do.
//   npm i --no-save @electric-sql/pglite && node scripts/check-migrations.mjs
// (--no-save keeps it out of package.json, so the deploy does not install it.)
let PGlite, pg_trgm;
try {
  ({ PGlite } = await import('@electric-sql/pglite'));
  ({ pg_trgm } = await import('@electric-sql/pglite/contrib/pg_trgm'));
} catch {
  console.log('First run: npm i --no-save @electric-sql/pglite');
  process.exit(1);
}
import { readdirSync, readFileSync } from 'node:fs';
const dir = new URL('../supabase/migrations/', import.meta.url).pathname;
let pgcrypto = {};
try { pgcrypto = { pgcrypto: (await import('@electric-sql/pglite/contrib/pgcrypto')).pgcrypto }; } catch {}
export async function freshDb({ twice = false, upTo = null } = {}) {
  const db = new PGlite({ extensions: { pg_trgm, ...pgcrypto } });
  await db.exec(`
    create schema if not exists auth;
    create table auth.users (id uuid primary key, email text, created_at timestamptz default now(), last_sign_in_at timestamptz);
    create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade, status text);
    create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal', coalesce(nullif(current_setting('request.jwt.aal', true), ''), 'aal1')) $$;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
    do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
    do $$ begin create role anon; exception when duplicate_object then null; end $$;
    create schema if not exists storage;
    create table storage.buckets (id text primary key, name text, public boolean);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security;
  `);
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql') && (!upTo || f.slice(0, 4) <= upTo)).sort();
  for (const f of files) {
    for (let i = 0; i < (twice ? 2 : 1); i++) {
      try { await db.exec(readFileSync(dir + f, 'utf8')); }
      catch (e) { throw new Error(`${f}${i ? ' (second run)' : ''}: ${e.message}`); }
    }
  }
  return db;
}

const db = await freshDb({ twice: true });
console.log('PASS  every migration runs, and runs again safely');
let failed = 0;
const check = (label, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`); if (!ok) failed++; };
const K = '11111111-1111-1111-1111-111111111111', G = '22222222-2222-2222-2222-222222222222';
await db.exec(`
  insert into applicants (id, full_name, phone, stage, notes, budget_pcm, council) values
    ('${K}', 'Anna Sample', null, 'lead', 'First note', null, 'Barnet'),
    ('${G}', 'Ana Sample', '+447700900123', 'viewing', 'Second note', 1100, 'Brent');
  insert into calls (applicant_id, direction, outcome) values ('${G}', 'outgoing', 'answered');
  insert into deals (applicant_id, address, status) values ('${K}', '1 Elm Road', 'sent'), ('${G}', '1 Elm Road', 'viewing'), ('${G}', '2 Oak Lane', 'interested');
  insert into receivables (kind, applicant_id, payer, amount) values ('letting_fee', '${G}', 'Watermint', 300);
  insert into requests (property_address, client_ids, type, message) values ('1 Elm Road', array['${G}', '${K}']::uuid[], 'availability', 'x');
  insert into activities (entity_type, entity_id, kind, body) values ('applicant', '${G}', 'note', 'old line');
`);
await db.query(`select merge_applicants($1, $2)`, [K, G]);
const one = async (sql) => (await db.query(sql)).rows;
const a = (await one(`select * from applicants`));
check('one record left, the kept one', a.length === 1 && a[0].id === K);
check('missing details filled in, kept ones kept', a[0].phone === '+447700900123' && Number(a[0].budget_pcm) === 1100 && a[0].council === 'Barnet', JSON.stringify({ phone: a[0].phone, budget: a[0].budget_pcm, council: a[0].council }));
check('notes joined', a[0].notes === 'First note\n\nSecond note', JSON.stringify(a[0].notes));
check('stage is the further one', a[0].stage === 'viewing');
check('calls moved', (await one(`select count(*)::int n from calls where applicant_id = '${K}'`))[0].n === 1);
const deals = await one(`select address, status from deals where applicant_id = '${K}' order by address`);
check('properties moved; one both were going for keeps the one that got further', deals.map((d) => `${d.address}:${d.status}`).join(',') === '1 Elm Road:viewing,2 Oak Lane:interested', JSON.stringify(deals));
check('fees moved', (await one(`select count(*)::int n from receivables where applicant_id = '${K}'`))[0].n === 1);
const req = await one(`select client_ids from requests`);
check('requests name the kept client once', JSON.stringify(req[0].client_ids) === JSON.stringify([K]), JSON.stringify(req[0].client_ids));
const acts = await one(`select body from activities where entity_id = '${K}' order by created_at`);
check('timeline moved, and says it was merged', acts.some((x) => x.body === 'old line') && acts.some((x) => x.body === "Merged Ana Sample's duplicate record into this one"), JSON.stringify(acts));
// merging into itself does nothing; a missing client is an error
await db.query(`select merge_applicants($1, $1)`, [K]);
check('merging a client into themselves changes nothing', (await one(`select count(*)::int n from applicants`))[0].n === 1);
let err = '';
try { await db.query(`select merge_applicants($1, $2)`, [K, '33333333-3333-3333-3333-333333333333']); } catch (e) { err = e.message; }
check('a client that is not there stops it', /Client not found/.test(err), err);
// invoice numbers from 0013
const n1 = (await one(`select next_invoice_no(1) n`))[0].n, n2 = (await one(`select next_invoice_no(1) n`))[0].n, n3 = (await one(`select next_invoice_no(50) n`))[0].n, n4 = (await one(`select next_invoice_no(1) n`))[0].n;
check('invoice numbers run on, never repeat, and respect the lowest number', [n1, n2, n3, n4].map(Number).join(',') === '1,2,50,51', [n1, n2, n3, n4].join(','));
// 0016: clients confirmed from the Bin are dated from when the Bin received them
const R = '44444444-4444-4444-4444-444444444444', M = '55555555-5555-5555-5555-555555555555', I = '66666666-6666-6666-6666-666666666666';
await db.exec(`
  insert into inbox_items (id, status, created_at) values ('${I}', 'confirmed', '2026-09-01T09:00:00Z');
  insert into applicants (id, full_name, stage, created_at, stage_changed_at, updated_at) values
    ('${R}', 'Rana Late', 'referred', '2026-09-20T10:00:00Z', '2026-09-20T10:00:00Z', '2026-09-26T10:00:00Z'),
    ('${M}', 'Mo Moved', 'viewing', '2026-09-20T10:00:00Z', '2026-09-25T10:00:00Z', '2026-09-26T10:00:00Z');
  insert into activities (entity_type, entity_id, kind, body, inbox_item_id) values
    ('applicant', '${R}', 'created', 'Created applicant Rana Late at stage referred (from screenshot)', '${I}'),
    ('applicant', '${M}', 'created', 'Created applicant Mo Moved at stage referred (from screenshot)', '${I}');
`);
await db.exec(readFileSync(dir + '0016_received_dates.sql', 'utf8'));
await db.exec(readFileSync(dir + '0016_received_dates.sql', 'utf8'));
const dated = Object.fromEntries((await one(`select id, created_at, stage_changed_at, updated_at from applicants where id in ('${R}', '${M}')`)).map((r) => [r.id, r]));
const iso = (d) => (d ? new Date(d).toISOString() : null);
check('a client from the Bin is dated from when the Bin received it', iso(dated[R].created_at) === '2026-09-01T09:00:00.000Z', iso(dated[R].created_at));
check('its stage, unmoved since, goes back with it', iso(dated[R].stage_changed_at) === '2026-09-01T09:00:00.000Z', iso(dated[R].stage_changed_at));
check('a stage moved later keeps its own date', iso(dated[M].stage_changed_at) === '2026-09-25T10:00:00.000Z' && iso(dated[M].created_at) === '2026-09-01T09:00:00.000Z');
check('"updated" times are left as they were', iso(dated[R].updated_at) === '2026-09-26T10:00:00.000Z', iso(dated[R].updated_at));
const trig = await one(`select tgenabled from pg_trigger where tgname = 'applicants_updated_at'`);
check('the "updated" clock is switched back on afterwards', trig[0]?.tgenabled === 'O', JSON.stringify(trig));

// 0018: LHA rates and postcode areas; team corrections for a postcode district are copied in, boroughs are not
await db.exec(`
  insert into settings (key, value) values ('app', '{"lhaAreaOverrides": {"NW11": "Inner North London", "NW10 4": "Inner West London", "Haringey": "Outer North London"}}')
    on conflict (key) do update set value = excluded.value;
`);
// as live had it before 0040 seeded the estimates: only corrections
await db.exec(`delete from postcode_brma where not manual_override`);
await db.exec(readFileSync(dir + '0018_lha_rates.sql', 'utf8'));
await db.exec(readFileSync(dir + '0018_lha_rates.sql', 'utf8'));
const pb = await one(`select postcode_prefix, brma, manual_override from postcode_brma order by postcode_prefix`);
check('postcode corrections copied from Team settings, checked by hand; borough ones stay in settings',
  JSON.stringify(pb.map((r) => [r.postcode_prefix, r.brma, r.manual_override])) === JSON.stringify([['NW10 4', 'Inner West London', true], ['NW11', 'Inner North London', true]]), JSON.stringify(pb));
await db.exec(`insert into lha_rates (brma, bedrooms, monthly_uc, source_url, effective_from) values ('Outer West London', 1, 1100, 'https://www.gov.uk/x', '2026-04-01')`);
let dupe = false;
try { await db.exec(`insert into lha_rates (brma, bedrooms, monthly_uc, source_url, effective_from) values ('Outer West London', 1, 1200, 'https://www.gov.uk/x', '2026-04-01')`); } catch { dupe = true; }
check('one rate per area, size and start date', dupe);
let bad = 0;
for (const sql of [
  `insert into lha_rates (brma, bedrooms, monthly_uc, source_url, effective_from) values ('X', 5, 100, 'u', '2026-04-01')`,
  `insert into lha_rates (brma, bedrooms, monthly_uc, source_url, effective_from) values ('X', 1, 0, 'u', '2026-04-01')`,
  `insert into lha_rates (brma, bedrooms, monthly_uc, effective_from) values ('X', 1, 100, '2026-04-01')`,
]) { try { await db.exec(sql); } catch { bad++; } }
check('a size over 4 bed, a zero rate or a rate with no source is refused', bad === 3, String(bad));
const rls = await one(`select relname, relrowsecurity from pg_class where relname in ('lha_rates', 'postcode_brma') order by relname`);
check('row level security is on for both new tables', rls.length === 2 && rls.every((r) => r.relrowsecurity));

// 0019: property checks; a backup copy is taken first, outside the schema the app reads
const back = await one(`select count(*)::int as n from keel_backup.properties_before_0019`);
check('properties are backed up into keel_backup before 0019 changes them', back.length === 1 && typeof back[0].n === 'number');
const inPublic = await one(`select count(*)::int as n from information_schema.tables where table_schema = 'public' and table_name like '%before_0019%'`);
check('the backup is not in the public schema the API serves', inPublic[0].n === 0);
await db.exec(`insert into properties (id, address_line, accommodation_type, suitable_for, bills_included, epc_rating) values
  ('77777777-7777-7777-7777-777777777777', '9 Test Row', 'shared_kitchen', array['uc_35_plus', 'sar_exempt'], array['water', 'internet'], 'C')`);
const cp = await one(`select accommodation_type, suitable_for, no_gas, photo_count from properties where id = '77777777-7777-7777-7777-777777777777'`);
check('the new property fields save', cp[0].accommodation_type === 'shared_kitchen' && cp[0].suitable_for.join() === 'uc_35_plus,sar_exempt' && cp[0].no_gas === false && cp[0].photo_count === null, JSON.stringify(cp[0]));
let refused = 0;
for (const sql of [
  `update properties set accommodation_type = 'castle' where id = '77777777-7777-7777-7777-777777777777'`,
  `update properties set suitable_for = array['students'] where id = '77777777-7777-7777-7777-777777777777'`,
  `update properties set epc_rating = 'H' where id = '77777777-7777-7777-7777-777777777777'`,
  `update properties set bills_included = array['pool'] where id = '77777777-7777-7777-7777-777777777777'`,
]) { try { await db.exec(sql); } catch { refused++; } }
check('a made-up type, suitability, EPC rating or bill is refused', refused === 4, String(refused));

// 0020: officers (HELM's table, made here when missing) gain send status; sends log; council schemes
const oid = (await one(`insert into officers (name, council, email) values ('Test Officer', 'Harrow', 'test.officer@harrow.example') returning id`))[0].id;
check('a new officer gets an id made for it', typeof oid === 'string' && oid.length > 10, String(oid));
const off = (await one(`select route_type, status, bounce_count from officers where id = '${oid}'`))[0];
check('officers start active, as housing officers, with no bounces', off.route_type === 'housing_officer' && off.status === 'active' && off.bounce_count === 0, JSON.stringify(off));
let offBad = 0;
for (const sql of [`update officers set status = 'retired' where id = '${oid}'`, `update officers set route_type = 'pigeon' where id = '${oid}'`,
  `insert into officer_sends (officer_id, kind) values ('${oid}', 'spam')`, `insert into council_schemes (council, max_incentive) values ('Harrow', -1)`]) {
  try { await db.exec(sql); } catch { offBad++; }
}
check('an unknown status, route, send kind or a negative incentive is refused', offBad === 4, String(offBad));
await db.exec(`insert into officer_sends (officer_id, kind) values ('${oid}', 'bulk'); insert into council_schemes (council, scheme_name, registered) values ('Islington', 'Rental alert', false);`);
const rls20 = await one(`select relname, relrowsecurity from pg_class where relname in ('officers', 'officer_sends', 'council_schemes') order by relname`);
check('row level security is on for officers, sends and schemes', rls20.length === 3 && rls20.every((r) => r.relrowsecurity));
// on a database that already had HELM's officers (with rows and a text id with no default), the backup is taken and the id gets a default
const helm = await freshDb({ upTo: '0019' });
await helm.exec(`create table officers (id text primary key, name text, council text, email text, temp text, score int, created_at timestamptz default now(), updated_at timestamptz default now());
  insert into officers (id, name, council, email, temp, score) values ('o-1', 'Old Officer', 'Brent', 'old@brent.example', 'hot', 80);`);
for (let i = 0; i < 2; i++) await helm.exec(readFileSync(dir + '0020_council_contacts.sql', 'utf8'));
const bk = await helm.query(`select id, temp, score from keel_backup.officers_before_0020`);
check('HELM officers are backed up as they were, once', bk.rows.length === 1 && bk.rows[0].temp === 'hot', JSON.stringify(bk.rows));
const kept = (await helm.query(`select id, name, temp, status, route_type from officers`)).rows[0];
check('HELM columns and rows are kept; new ones start active', kept.id === 'o-1' && kept.temp === 'hot' && kept.status === 'active' && kept.route_type === 'housing_officer', JSON.stringify(kept));
const newId = (await helm.query(`insert into officers (name) values ('New One') returning id`)).rows[0].id;
check('a text id with no default gets one, so Keel can add officers', typeof newId === 'string' && newId.length > 10, String(newId));

// 0021: placements hang off moved-in deals; made for every moved-in deal once, noted on the timeline
const fresh21 = await freshDb({ upTo: '0020' });
await fresh21.exec(`
  insert into providers (id, name, tag) values ('88888888-8888-8888-8888-888888888888', 'Test Partner', 'TSTP');
  insert into applicants (id, full_name, stage, council, officer_email) values ('99999999-9999-9999-9999-999999999999', 'Placed Person', 'placed', 'Harrow', 'o@harrow.example');
  insert into applicants (id, full_name, stage) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Still Looking', 'viewing');
  insert into properties (id, address_line, rent_pcm, provider_id) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '1 Moved Road', 1100, '88888888-8888-8888-8888-888888888888');
  insert into deals (id, applicant_id, property_id, address, status, move_in_on) values
    ('cccccccc-cccc-cccc-cccc-cccccccccccc', '99999999-9999-9999-9999-999999999999', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '1 Moved Road', 'moved_in', '2026-10-01'),
    ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', null, '2 Viewing Road', 'viewing', null);
`);
for (let i = 0; i < 2; i++) await fresh21.exec(readFileSync(dir + '0021_placements.sql', 'utf8'));
const pl = (await fresh21.query(`select deal_id, council, move_in_date, rent_pcm, provider_id, route, split_agreed_in_writing from placements`)).rows;
check('one placement per moved-in deal, made once, with council, move-in, rent, partner and route',
  pl.length === 1 && pl[0].council === 'Harrow' && Number(pl[0].rent_pcm) === 1100 && pl[0].provider_id === '88888888-8888-8888-8888-888888888888' && pl[0].route === 'officer' && pl[0].split_agreed_in_writing === false, JSON.stringify(pl));
const plAct = (await fresh21.query(`select count(*)::int as n from activities where body like 'Placement recorded%'`)).rows[0].n;
check('each placement made is noted on the timeline, once', plAct === 1, String(plAct));
let plBad = 0;
for (const sql of [`update placements set route = 'walk_in'`, `update placements set fee_type = 'tips'`, `update placements set invoiced_by = 'council'`, `update placements set keel_share_pct = 120`,
  `insert into placements (applicant_id, deal_id) values ('99999999-9999-9999-9999-999999999999', 'cccccccc-cccc-cccc-cccc-cccccccccccc')`]) {
  try { await fresh21.exec(sql); } catch { plBad++; }
}
check('an unknown route, fee type or invoicer, a share over 100%, or a second placement for one deal is refused', plBad === 5, String(plBad));
const plBackup = (await fresh21.query(`select count(*)::int as n from keel_backup.placements_before_0021`)).rows[0].n;
check('placements are backed up first', plBackup === 0);

// 0022: how each viewing went, why a deal was lost, replies to officers; deals and applicants backed up, nothing filled in
const fresh22 = await freshDb({ upTo: '0021' });
await fresh22.exec(`
  insert into applicants (id, full_name, stage) values ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'Viewed Person', 'viewing');
  insert into deals (id, applicant_id, address, status, viewing_at, fell_through_reason) values
    ('ffffffff-ffff-ffff-ffff-ffffffffffff', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', '3 Seen Road', 'fell_through', '2026-10-01 14:00', 'Client said no');
`);
for (let i = 0; i < 2; i++) await fresh22.exec(readFileSync(dir + '0022_viewings.sql', 'utf8'));
const vd = (await fresh22.query(`select viewing_outcome, reason_lost, outcome_at, outcome_sent_to_officer_at from deals`)).rows[0];
check('deals gain outcome columns, and nothing is filled in for old ones', vd && vd.viewing_outcome === null && vd.reason_lost === null && vd.outcome_sent_to_officer_at === null, JSON.stringify(vd));
await fresh22.exec(`update deals set viewing_outcome = 'no_show', reason_lost = 'too_far', outcome_sent_to_officer_at = now();
  update applicants set nominated_at = now(), officer_replied_at = now();`);
let vBad = 0;
for (const sql of [`update deals set viewing_outcome = 'maybe'`, `update deals set reason_lost = 'weather'`]) {
  try { await fresh22.exec(sql); } catch { vBad++; }
}
check('an unknown outcome or reason lost is refused', vBad === 2, String(vBad));
const vBackup = (await fresh22.query(`select (select count(*)::int from keel_backup.deals_before_0022) as d, (select count(*)::int from keel_backup.applicants_before_0022) as a`)).rows[0];
check('deals and applicants are backed up first, once', vBackup.d === 1 && vBackup.a === 1, JSON.stringify(vBackup));

// 0023: what matching needs on every client; applicants backed up, nothing filled in
const fresh23 = await freshDb({ upTo: '0022' });
await fresh23.exec(`insert into applicants (id, full_name, stage) values ('abababab-abab-abab-abab-abababababab', 'Match Person', 'lead');`);
for (let i = 0; i < 2; i++) await fresh23.exec(readFileSync(dir + '0023_matching.sql', 'utf8'));
const m23 = (await fresh23.query(`select postcode_area, age_band, benefit_cap from applicants`)).rows[0];
check('clients gain postcode area, age band and benefit cap, empty', m23 && m23.postcode_area === null && m23.age_band === null && m23.benefit_cap === null, JSON.stringify(m23));
await fresh23.exec(`update applicants set postcode_area = 'HA1, HA2', age_band = 'under_35', benefit_cap = 'capped'`);
let mBad = 0;
for (const sql of [`update applicants set age_band = '40'`, `update applicants set benefit_cap = 'maybe'`]) {
  try { await fresh23.exec(sql); } catch { mBad++; }
}
check('an unknown age band or benefit cap is refused', mBad === 2, String(mBad));
const m23b = (await fresh23.query(`select count(*)::int as n from keel_backup.applicants_before_0023`)).rows[0].n;
check('applicants are backed up first', m23b === 1, String(m23b));

// 0024: the Mailer: photo links on properties (3 at most), the properties and subject of each officer send
const fresh24 = await freshDb({ upTo: '0023' });
await fresh24.exec(`insert into properties (id, address_line) values ('cdcdcdcd-cdcd-cdcd-cdcd-cdcdcdcdcdcd', '1 Photo Road');
  insert into officers (id, name, email) values ('efefefef-efef-efef-efef-efefefefefef', 'Mail Person', 'mp@example.test');
  insert into officer_sends (officer_id, kind, address) values ('efefefef-efef-efef-efef-efefefefefef', 'bulk', 'mp@example.test');`);
for (let i = 0; i < 2; i++) await fresh24.exec(readFileSync(dir + '0024_mailer.sql', 'utf8'));
const p24 = (await fresh24.query(`select photo_urls from properties`)).rows[0];
const s24 = (await fresh24.query(`select property_ids, subject from officer_sends`)).rows[0];
check('properties gain photo links, sends their properties and subject (empty to start)', Array.isArray(p24.photo_urls) && p24.photo_urls.length === 0 && Array.isArray(s24.property_ids) && s24.subject === null, JSON.stringify({ p24, s24 }));
await fresh24.exec(`update properties set photo_urls = array['https://a', 'https://b', 'https://c']`);
let pBad = 0;
try { await fresh24.exec(`update properties set photo_urls = array['1', '2', '3', '4']`); } catch { pBad++; }
check('a fourth photo link is refused', pBad === 1);
const b24 = (await fresh24.query(`select (select count(*)::int from keel_backup.properties_before_0024) as p, (select count(*)::int from keel_backup.officer_sends_before_0024) as s`)).rows[0];
check('properties and officer sends are backed up first', b24.p === 1 && b24.s === 1, JSON.stringify(b24));

// 0025: ready by default; a property is held back only when marked not ready by hand
const fresh25 = await freshDb({ upTo: '0024' });
await fresh25.exec(`insert into properties (id, address_line) values ('dededede-dede-dede-dede-dededededede', '1 Ready Road');`);
for (let i = 0; i < 2; i++) await fresh25.exec(readFileSync(dir + '0025_ready_by_default.sql', 'utf8'));
const p25 = (await fresh25.query(`select not_ready_at, not_ready_note from properties`)).rows[0];
check('properties gain not ready (empty: ready)', p25 && p25.not_ready_at === null && p25.not_ready_note === null, JSON.stringify(p25));
await fresh25.exec(`update properties set not_ready_at = now(), not_ready_note = 'Waiting for the EICR'`);
const b25 = (await fresh25.query(`select count(*)::int as n from keel_backup.properties_before_0025`)).rows[0].n;
check('properties are backed up first', b25 === 1, String(b25));

// 0026: emails brought in from Outlook, each once
const fresh26 = await freshDb({ upTo: '0025' });
for (let i = 0; i < 2; i++) await fresh26.exec(readFileSync(dir + '0026_outlook.sql', 'utf8'));
await fresh26.exec(`insert into outlook_messages (message_id, from_address, received_at, handled) values ('<a@x>', 'jo@harrow.gov.uk', now(), 'reply')`);
let dup26 = 0, bad26 = 0;
try { await fresh26.exec(`insert into outlook_messages (message_id, from_address, received_at) values ('<a@x>', 'jo@harrow.gov.uk', now())`); } catch { dup26++; }
try { await fresh26.exec(`insert into outlook_messages (message_id, from_address, received_at, handled) values ('<b@x>', 'jo@harrow.gov.uk', now(), 'sent')`); } catch { bad26++; }
const rls26 = (await fresh26.query(`select relrowsecurity as on from pg_class where relname = 'outlook_messages'`)).rows[0];
check('outlook messages: each email once, only known outcomes, row level security on', dup26 === 1 && bad26 === 1 && rls26?.on === true, JSON.stringify({ dup26, bad26, rls26 }));

// 0027: push notifications: one row per device, keys and log for the server only
const fresh27 = await freshDb({ upTo: '0026' });
for (let i = 0; i < 2; i++) await fresh27.exec(readFileSync(dir + '0027_push.sql', 'utf8'));
await fresh27.exec(`insert into auth.users (id) values ('abababab-abab-abab-abab-abababababab')`);
await fresh27.exec(`insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ('abababab-abab-abab-abab-abababababab', 'https://push.example/1', 'k', 'a')`);
let dup27 = 0, two27 = 0;
try { await fresh27.exec(`insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ('abababab-abab-abab-abab-abababababab', 'https://push.example/1', 'k', 'a')`); } catch { dup27++; }
await fresh27.exec(`insert into push_keys (public_key, private_key) values ('pub', 'priv')`);
try { await fresh27.exec(`insert into push_keys (id, public_key, private_key) values (2, 'pub', 'priv')`); } catch { two27++; }
const rls27 = (await fresh27.query(`select count(*)::int as n from pg_class where relname in ('push_subscriptions', 'push_keys', 'push_log') and relrowsecurity`)).rows[0].n;
const pol27 = (await fresh27.query(`select count(*)::int as n from pg_policies where tablename in ('push_keys', 'push_log')`)).rows[0].n;
check('push: one row per device, one set of keys, RLS on all three, no policy opens the keys or the log', dup27 === 1 && two27 === 1 && rls27 === 3 && pol27 === 0,
  JSON.stringify({ dup27, two27, rls27, pol27 }));

// 0028 to 0038: the matching brief (bedrooms, tiers, top-up, availability, media, anchor, women only, landlord rules,
// bills, last contact, intake wishes). Each backs up what it changes, refuses nonsense and fills in nothing it should not.
const fresh28 = await freshDb({ upTo: '0027' });
await fresh28.exec(`insert into applicants (id, full_name, stage, household_type, on_uc, council_registered, tier) values
  ('a0a0a0a0-a0a0-a0a0-a0a0-a0a0a0a0a0a0', 'Old Tier', 'lead', 'single', true, true, 3),
  ('b0b0b0b0-b0b0-b0b0-b0b0-b0b0b0b0b0b0', 'Hand Set', 'lead', null, null, null, 1);
  update applicants set tier_locked = true where full_name = 'Hand Set';
  insert into properties (id, address_line) values ('c0c0c0c0-c0c0-c0c0-c0c0-c0c0c0c0c0c0', '1 New Road');
  insert into inbox_items (id, status, created_at) values ('d0d0d0d0-d0d0-d0d0-d0d0-d0d0d0d0d0d0', 'confirmed', '2026-10-20T09:00:00Z');
  insert into activities (entity_type, entity_id, kind, body, inbox_item_id) values ('applicant', 'a0a0a0a0-a0a0-a0a0-a0a0-a0a0a0a0a0a0', 'created', 'from the Bin', 'd0d0d0d0-d0d0-d0d0-d0d0-d0d0d0d0d0d0');
  insert into activities (entity_type, entity_id, kind, body, created_at) values ('applicant', 'a0a0a0a0-a0a0-a0a0-a0a0-a0a0a0a0a0a0', 'whatsapp', 'Sent 1 New Road on WhatsApp', '2026-10-21T10:00:00Z');`);
const later = readdirSync(dir).filter((f) => f.endsWith('.sql') && f.slice(0, 4) >= '0028' && f.slice(0, 4) <= '0038').sort();
for (const f of later) for (let i = 0; i < 2; i++) await fresh28.exec(readFileSync(dir + f, 'utf8'));
const cols28 = (await fresh28.query(`select table_name || '.' || column_name as c from information_schema.columns where table_schema = 'public'
  and (table_name, column_name) in (('applicants', 'bedrooms_needed'), ('applicants', 'max_top_up'), ('properties', 'availability_confirmed_at'),
  ('properties', 'has_media'), ('properties', 'media_url'), ('applicants', 'anchor'), ('applicants', 'anchor_postcode'), ('applicants', 'max_travel_mins'),
  ('applicants', 'female_only'), ('properties', 'female_only'), ('properties', 'landlord_criteria'), ('properties', 'bills_status'),
  ('applicants', 'last_contact_at'), ('applicants', 'last_inbound_at'), ('applicants', 'move_by'), ('applicants', 'wants_outdoor'))`)).rows.length;
check('0028 to 0038 add every new column', cols28 === 16, String(cols28));
let bad28 = 0;
for (const sql of [`update applicants set bedrooms_needed = 9`, `update applicants set max_top_up = -5`, `update applicants set max_travel_mins = 1`,
  `update properties set landlord_criteria = '[1]'`, `update properties set bills_status = 'sometimes'`]) {
  try { await fresh28.exec(sql); } catch { bad28++; }
}
check('nonsense is refused: 9 bedrooms, a negative top-up, a 1 minute journey, criteria that are not a record, unknown bills', bad28 === 5, String(bad28));
const backups28 = (await fresh28.query(`select count(*)::int as n from information_schema.tables where table_schema = 'keel_backup' and table_name similar to '%_before_00(28|29|30|31|32|33|34|35|36|37|38)'`)).rows[0].n;
check('each of them backs up what it changes first (0034 both tables)', backups28 === 12, String(backups28));
const t28 = Object.fromEntries((await fresh28.query(`select full_name, tier from applicants`)).rows.map((r) => [r.full_name, r.tier]));
check('0029: stale tiers are worked out again once; a tier set by hand stays', t28['Old Tier'] === 2 && t28['Hand Set'] === 1, JSON.stringify(t28));
const moved28 = (await fresh28.query(`select count(*)::int as n from activities where body like 'Tier worked out again by the database (0029)%'`)).rows[0].n;
check('0029: each tier it moves goes on the timeline, once (it runs twice)', moved28 === 1, String(moved28));
await fresh28.exec(`insert into applicants (full_name, stage, household_type, on_uc, council_registered) values ('New Client', 'lead', 'single', true, true)`);
check('0029: a new client gets their tier from the database', (await fresh28.query(`select tier from applicants where full_name = 'New Client'`)).rows[0].tier === 2);
const c37 = (await fresh28.query(`select last_contact_at::text as c, last_inbound_at::text as i from applicants where full_name = 'Old Tier'`)).rows[0];
check('0037: last contact and last message filled from the timeline and the Bin', c37.c.startsWith('2026-10-21') && c37.i.startsWith('2026-10-20'), JSON.stringify(c37));
const fn28 = (await fresh28.query(`select has_function_privilege('anon', 'keel_tier_for(applicants, jsonb)', 'execute') as anon`)).rows[0];
check('0029: signed-out visitors cannot run the tier functions', fn28.anon === false);

// 0040: every postcode district's estimated LHA area on file; a correction checked by hand is never overwritten
for (let i = 0; i < 2; i++) await db.exec(readFileSync(dir + '0040_postcode_brma_seed.sql', 'utf8'));
const seeded = (await one(`select count(*)::int as n from postcode_brma where not manual_override`))[0].n;
const nw11 = (await one(`select brma, manual_override from postcode_brma where postcode_prefix = 'NW11'`))[0];
const ub8 = (await one(`select brma from postcode_brma where postcode_prefix = 'UB8'`))[0];
check('0040: districts seeded as estimates, corrections kept, UB8 is Outer West London', seeded > 400 && nw11.manual_override === true && ub8?.brma === 'Outer West London',
  JSON.stringify({ seeded, nw11, ub8 }));

// 0041: tier rules saved with the new conditions before 0041 ran are worked out once when it runs, on the timeline
const fresh41 = await freshDb({ upTo: '0040' });
await fresh41.exec(`insert into settings (key, value) values ('app', '{"tierLogic":{"tiers":[{"label":"Officer","all":[],"any":[{"field":"officerReferral","op":"yes"}]},{"label":"Rest","all":[],"any":[]}]}}')
    on conflict (key) do update set value = excluded.value;
  insert into applicants (id, full_name, stage, officer_email) values ('f1f1f1f1-f1f1-f1f1-f1f1-f1f1f1f1f1f1', 'Ola Officer', 'referred', 'o@harrow.gov.uk');`);
const before41 = (await fresh41.query(`select tier from applicants where id = 'f1f1f1f1-f1f1-f1f1-f1f1-f1f1f1f1f1f1'`)).rows[0].tier;
for (let i = 0; i < 2; i++) await fresh41.exec(readFileSync(dir + '0041_tier_fields.sql', 'utf8'));
const after41 = (await fresh41.query(`select tier from applicants where id = 'f1f1f1f1-f1f1-f1f1-f1f1-f1f1f1f1f1f1'`)).rows[0].tier;
const act41 = (await fresh41.query(`select count(*)::int as n from activities where body like '%(0041)%'`)).rows[0].n;
check('0041: an officer referral under rules saved early moves to its tier once 0041 runs, once on the timeline', before41 === 2 && after41 === 1 && act41 === 1,
  JSON.stringify({ before41, after41, act41 }));

// 0042: Invoiced between Due and Paid; invoices already raised while Due move to it, once, on the timeline
const fresh42 = await freshDb({ upTo: '0041' });
await fresh42.exec(`insert into applicants (id, full_name, stage) values ('e0e0e0e0-e0e0-e0e0-e0e0-e0e0e0e0e0e0', 'Rio Sample', 'placed');
  insert into receivables (kind, applicant_id, payer, amount, invoice_number, invoiced_on) values
    ('letting_fee', 'e0e0e0e0-e0e0-e0e0-e0e0-e0e0e0e0e0e0', 'Watermint', 300, 'KL-INV-0102', '2026-11-09'),
    ('letting_fee', 'e0e0e0e0-e0e0-e0e0-e0e0-e0e0e0e0e0e0', 'Watermint', 250, null, null);`);
for (let i = 0; i < 2; i++) await fresh42.exec(readFileSync(dir + '0042_invoiced_status.sql', 'utf8'));
const st42 = (await fresh42.query(`select coalesce(invoice_number, '-') as n, status from receivables order by n`)).rows.map((r) => `${r.n}:${r.status}`).join(',');
const act42 = (await fresh42.query(`select count(*)::int as n from activities where body like 'Invoice KL-INV-0102%(0042)'`)).rows[0].n;
let bad42 = 0;
try { await fresh42.exec(`update receivables set status = 'sent'`); } catch { bad42++; }
check('0042: an invoice raised while Due becomes Invoiced, once, on the timeline; unknown statuses still refused', st42 === '-:due,KL-INV-0102:invoiced' && act42 === 1 && bad42 === 1,
  JSON.stringify({ st42, act42, bad42 }));

// 0043: outreach on each client; only the five results are allowed
let bad43 = 0;
await db.exec(`update applicants set outreach_status = 'no_reply', last_outreach_at = now() where id = (select id from applicants limit 1)`);
try { await db.exec(`update applicants set outreach_status = 'ignored'`); } catch { bad43++; }
const st43 = (await one(`select count(*)::int as n from applicants where outreach_status = 'no_reply'`))[0].n;
check('0043: outreach result saved, anything but the five refused', bad43 === 1 && st43 === 1, JSON.stringify({ bad43, st43 }));

// 0045: triage kept per client and the machine's ticks; signed-in people read, nobody writes through the API
await db.exec(`insert into client_triage (applicant_id, priority, score) select id, 'hot', 80 from applicants limit 1 on conflict (applicant_id) do update set score = excluded.score`);
let bad45 = 0;
try { await db.exec(`insert into client_triage (applicant_id, priority) select id, 'boiling' from applicants offset 1 limit 1`); } catch { bad45++; }
await db.exec(`insert into machine_ticks (checked, changed, hot, late, summary) values (3, 1, 1, 0, 'Checked 3')`);
const t45 = (await one(`select (select count(*)::int from client_triage) as tri, (select count(*)::int from machine_ticks) as ticks,
  (select relrowsecurity from pg_class where relname = 'client_triage') as rls1, (select relrowsecurity from pg_class where relname = 'machine_ticks') as rls2`))[0];
check('0045: triage kept per client (only hot, warm, cool or parked), ticks logged, RLS on both', bad45 === 1 && t45.tri === 1 && t45.ticks === 1 && t45.rls1 && t45.rls2, JSON.stringify({ bad45, ...t45 }));

// 0046: council emails, one row per email, address and direction; read again, nothing doubles
const mail46 = `insert into council_emails (message_id, address, direction, at, subject, kind) values ('<m1>', 'lettings@council.example', 'sent', now(), 'Keel Lettings - Available units', 'mailer'),
  ('<m1>', 'other@council.example', 'sent', now(), 'Keel Lettings - Available units', 'mailer') on conflict (message_id, address, direction) do nothing`;
await db.exec(mail46); await db.exec(mail46);
let bad46 = 0;
try { await db.exec(`insert into council_emails (message_id, address, direction, at, kind) values ('<m2>', 'a@council.example', 'sent', now(), 'spam')`); } catch { bad46++; }
const t46 = (await one(`select (select count(*)::int from council_emails) as n, (select relrowsecurity from pg_class where relname = 'council_emails') as rls`))[0];
check('0046: council emails kept once each, only the four kinds, RLS on', t46.n === 2 && t46.rls && bad46 === 1, JSON.stringify({ bad46, ...t46 }));

// 0047 to 0050, as each person would meet them: the owner, a co-worker, a viewer, and a stranger who made an account
{
  const [OWN, CO, VIEW, OUT] = ['a1', 'b2', 'c3', 'd4'].map((x) => `${x}000000-0000-0000-0000-000000000000`);
  const d = await freshDb({ upTo: '0046' });
  await d.exec(`insert into auth.users (id, email) values ('${OWN}', 'owner@example.com'), ('${CO}', 'co@example.com'), ('${VIEW}', 'view@example.com'), ('${OUT}', 'out@example.com');
    insert into profiles (id, email) values ('${OWN}', 'owner@example.com');
    insert into applicants (id, full_name, phone, email, stage, notes) values ('${K}', 'Test Client', '+447700900123', 'client@example.com', 'lead', 'On PIP'), ('${G}', 'Other Person', '+447700900999', null, 'placed', 'Moved');`);
  for (const f of readdirSync(dir).filter((x) => x.slice(0, 4) >= '0047').sort()) for (let i = 0; i < 2; i++) await d.exec(readFileSync(dir + f, 'utf8'));
  await d.exec(`grant usage on schema auth, public, storage to authenticated; grant select, insert, update, delete on all tables in schema public to authenticated; grant select, insert, delete on storage.objects to authenticated;
    revoke all on team_members, audit_log from authenticated; grant select on team_members, audit_log to authenticated;
    do $$ begin create policy t_read on storage.objects for select to authenticated using (bucket_id = 'bin'); exception when duplicate_object then null; end $$;
    insert into storage.buckets (id, name) values ('bin', 'bin') on conflict do nothing; insert into storage.objects (bucket_id, name) values ('bin', 'shot.jpg');`);
  const as = async (uid, sql, aal = 'aal1') => {
    await d.exec(`select set_config('request.jwt.sub', '${uid}', false), set_config('request.jwt.aal', '${aal}', false); set role authenticated;`);
    try { return { rows: (await d.query(sql)).rows }; } catch (e) { return { error: e.message }; } finally { await d.exec(`reset role; select set_config('request.jwt.sub', '', false)`); }
  };
  const n = async (uid, t = 'applicants', aal) => (await as(uid, `select count(*)::int as n from ${t}`, aal)).rows?.[0]?.n;
  check('0047: the owner opens clients, a stranger with an account opens nothing', (await n(OWN)) === 2 && (await n(OUT)) === 0, JSON.stringify([await n(OWN), await n(OUT)]));
  const open = [];
  for (const { relname } of (await d.query(`select relname from pg_class c join pg_namespace x on x.oid = c.relnamespace where x.nspname = 'public' and relkind = 'r'`)).rows) {
    const g = (await d.query(`select count(*)::int as n from pg_policies where schemaname = 'public' and tablename = '${relname}' and policyname like 'keel_guard_%' and permissive = 'RESTRICTIVE'`)).rows[0].n;
    if (g !== 4) open.push(relname);
  }
  check('0047: every table carries the team rule', !open.length, open.join(', '));
  check('0047: a stranger cannot write, make a profile, see screenshots or take an invoice number',
    !!(await as(OUT, `insert into applicants (full_name) values ('x')`)).error && !!(await as(OUT, `insert into profiles (id, email) values ('${OUT}', 'out@example.com')`)).error
    && (await n(OUT, 'storage.objects')) === 0 && (await n(OWN, 'storage.objects')) === 1 && !!(await as(OUT, `select next_invoice_no(1)`)).error);
  check('0047: only the owner lets people in', !!(await as(OUT, `select keel_set_access('${OUT}', 'member')`)).error && !(await as(OWN, `select keel_set_access('${CO}', 'member')`)).error
    && !(await as(OWN, `select keel_set_access('${VIEW}', 'viewer')`)).error && !!(await as(CO, `select * from keel_accounts()`)).error && (await as(OWN, `select * from keel_accounts()`)).rows?.length === 4);
  await as(CO, `insert into profiles (id, email) values ('${CO}', 'co@example.com')`);
  const co = await as(CO, `update applicants set notes = 'On PIP and UC', council = 'Brent' where id = '${K}' returning id`);
  const viewer = [await n(VIEW), (await as(VIEW, `update applicants set notes = 'x' where id = '${K}' returning id`)).rows?.length, (await as(VIEW, `delete from applicants returning id`)).rows?.length,
    !!(await as(VIEW, `insert into applicants (full_name) values ('x')`)).error, !(await as(VIEW, `insert into settings (key, value) values ('user:${VIEW}', '{}')`)).error];
  check('0047: a co-worker sees and changes; a viewer sees, keeps their own settings, and changes nothing', co.rows?.length === 1 && JSON.stringify(viewer) === '[2,0,0,true,true]', JSON.stringify({ co, viewer }));
  check('0047: a co-worker cannot make themselves owner or change access', !!(await as(CO, `update profiles set role = 'owner' where id = '${CO}'`)).error && !!(await as(CO, `update team_members set access = 'member' where user_id = '${VIEW}'`)).error);
  await as(OWN, `select keel_set_access('${VIEW}', 'none')`);
  check('0047: let go, and shut out straight away', (await n(VIEW)) === 0);
  // 0050: a new person starts on homes only, and opens no table at all
  const NEW = 'e5000000-0000-0000-0000-000000000000';
  await d.exec(`insert into auth.users (id, email) values ('${NEW}', 'new@example.com');
    insert into team_members (user_id, email) values ('${NEW}', 'new@example.com');
    insert into settings (key, value) values ('app', '{"targets": {"week": 2}}') on conflict (key) do nothing;
    insert into properties (address_line, status, notes, rent_pcm, not_ready_at) values ('Flat 1', 'void', 'Keys with the caretaker', 1200, null), ('Flat 2', 'let', null, 1000, null),
      ('Flat 3', 'void', 'CONFIDENTIAL address', 900, null), ('Flat 4', 'void', null, 900, now()), ('Flat 5', 'void', 'Safeguarding: do not place', 900, null);`);
  const names = (await d.query(`select relname from pg_class c join pg_namespace x on x.oid = c.relnamespace where x.nspname = 'public' and relkind in ('r', 'v')`)).rows.map((r) => r.relname);
  const opened = [];
  for (const t of names) if ((await n(NEW, t)) > 0) opened.push(t);
  const homes = (await as(NEW, `select * from keel_homes()`)).rows ?? [];
  const doorNew = (await as(NEW, `select keel_door() as j`)).rows[0].j;
  check('0050: a new person opens no table and no screenshot, and changes nothing', names.length > 25 && !opened.length && (await n(NEW, 'storage.objects')) === 0
    && !!(await as(NEW, `insert into applicants (full_name) values ('x')`)).error && !!(await as(NEW, `select next_invoice_no(1)`)).error && !!(await as(NEW, `select keel_person_record('${K}')`)).error
    && !!(await as(NEW, `select keel_set_access('${NEW}', 'member')`)).error, JSON.stringify({ tables: names.length, opened }));
  check('0050: they see available homes only, without notes, supplier or private addresses; a stranger sees none', homes.length === 1 && homes[0].address === 'Flat 1' && !JSON.stringify(homes).includes('caretaker')
    && !('notes' in homes[0]) && !('provider_id' in homes[0]) && ((await as(OUT, `select * from keel_homes()`)).rows ?? []).length === 0 && doorNew.allowed && doorNew.access === 'limited', JSON.stringify({ homes, doorNew }));
  await as(OWN, `select keel_set_access('${NEW}', 'viewer')`);
  const raised = await n(NEW);
  await as(OWN, `select keel_set_access('${NEW}', 'limited')`);
  check('0050: the owner opens clients to them, and closes them again', raised === 2 && (await n(NEW)) === 0);
  await as(OWN, `select keel_set_access('${NEW}', 'none')`);
  check('0050: shut out sees no homes either; an account let go comes back without clients', ((await as(NEW, `select * from keel_homes()`)).rows ?? []).length === 0
    && (await d.query(`select access from team_members where user_id = '${NEW}'`)).rows[0].access === 'limited');

  await d.exec(`insert into auth.mfa_factors (user_id, status) values ('${OWN}', 'verified'), ('${CO}', 'unverified')`);
  const door = async (uid, aal) => (await as(uid, `select keel_door() as j`, aal)).rows[0].j;
  check('0047: with a code set up, a password alone opens nothing; the code does', (await n(OWN)) === 0 && (await n(OWN, 'applicants', 'aal2')) === 2 && (await n(CO)) === 2
    && (await door(OWN)).has_code && !(await door(OWN)).allowed && (await door(OWN, 'aal2')).allowed && !(await door(OUT)).team, JSON.stringify([await door(OWN), await door(OUT)]));
  await as(OWN, `insert into settings (key, value) values ('app', '{"security": {"requireCode": true}}') on conflict (key) do update set value = excluded.value`, 'aal2');
  check('0047: a code asked of everyone shuts out whoever has none yet', (await n(CO)) === 0 && (await door(CO)).code_required && (await door(CO)).team);
  await as(OWN, `update settings set value = '{}' where key = 'app'`, 'aal2');

  // 0048
  for (let i = 0; i < 2; i++) await as(CO, `select keel_note('viewed', '${K}')`);
  await as(OUT, `select keel_note('viewed', '${K}')`);
  const log = (await as(OWN, `select action, fields, actor from audit_log where client_id = '${K}' order by id`, 'aal2')).rows;
  check('0048: changes name the answers, never what they say; a page opened twice is one line; a stranger writes none',
    log.filter((l) => l.action === 'viewed').length === 1 && log.some((l) => l.action === 'changed' && l.fields.includes('notes') && l.fields.includes('council') && l.actor === CO) && !JSON.stringify(log).includes('PIP'), JSON.stringify(log));
  check('0048: only the owner reads the log and nobody edits it', (await n(CO, 'audit_log')) === 0 && !!(await as(OWN, `delete from audit_log`, 'aal2')).error);

  // 0049
  await d.exec(`insert into inbox_items (id, status, raw_text, image_path, extraction) values ('${I}', 'confirmed', 'Test Client wants a studio', 'bin/shot.jpg', '{"applicant": {"phone": "07700 900123"}}');
    insert into activities (entity_type, entity_id, kind, body) values ('applicant', '${K}', 'note', 'Said they are on PIP'), ('property', '${R}', 'updated', 'Fell through with Test Client');
    insert into requests (property_address, client_ids, type, message) values ('1 Elm Road', array['${K}', '${G}']::uuid[], 'availability', 'Test, single, PIP');
    insert into receivables (kind, applicant_id, payer, amount, notes) values ('letting_fee', '${G}', '[Provider]', 300, 'for Other Person');
    insert into keel_backup.applicants_before_0043 (id, full_name) select id, full_name from applicants where not exists (select 1 from keel_backup.applicants_before_0043 b where b.id = applicants.id);`);
  check('0049: only the owner exports or erases', !!(await as(CO, `select keel_person_record('${K}')`)).error && !!(await as(CO, `select keel_erase_client('${K}', 'x')`)).error);
  const rec = (await as(OWN, `select keel_person_record('${K}') as j`, 'aal2')).rows?.[0]?.j;
  check('0049: the export holds what came in, the timeline and the record', rec?.client.full_name === 'Test Client' && rec.received.length === 1 && rec.timeline.length === 1 && rec.requests.length === 1, JSON.stringify(rec)?.slice(0, 200));
  const er = await as(OWN, `select keel_erase_client('${K}', 'They asked') as j`, 'aal2');
  const er2 = await as(OWN, `select keel_erase_client('${G}', 'They asked') as j`, 'aal2');
  const all = [];
  for (const { s, t } of (await d.query(`select table_schema as s, table_name as t from information_schema.tables where table_schema in ('public', 'keel_backup') and table_type = 'BASE TABLE'`)).rows) {
    const hit = (await d.query(`select count(*)::int as n from ${s}.${t} x where x::text ~* 'Test Client|Other Person|7700 ?900(123|999)|client@example|On PIP|single, PIP'`)).rows[0].n;
    if (hit) all.push(`${s}.${t}`);
  }
  check('0049: erased from every table, backups too; the screenshot named for deleting', !all.length && er.rows?.[0].j.images[0] === 'bin/shot.jpg' && er.rows[0].j.kept_money === false, JSON.stringify({ all, er }));
  const left = (await d.query(`select a.full_name, a.stage, a.phone, r.amount::int as amount from applicants a join receivables r on r.applicant_id = a.id`)).rows;
  check('0049: a client money is recorded against leaves the money, not the person', er2.rows?.[0].j.kept_money === true && JSON.stringify(left) === JSON.stringify([{ full_name: 'Erased client', stage: 'placed', phone: null, amount: 300 }]), JSON.stringify({ left, er2 }));
  const last = (await as(OWN, `select action, note from audit_log where action = 'erased' order by id`, 'aal2')).rows;
  check('0049: the log says it was done and why', last?.length === 2 && last[0].note === 'They asked', JSON.stringify(last));
}

// 0051 to 0053: a merge undone puts both records back exactly; pairs who are not the same person; tasks
{
  const [OWN, CO, VIEW, OUT, LIM] = ['a1', 'b2', 'c3', 'd4', 'e5'].map((x) => `${x}000000-0000-0000-0000-000000000000`);
  const d = await freshDb();
  const D1 = 'd1d1d1d1-0000-0000-0000-000000000001', D2 = 'd1d1d1d1-0000-0000-0000-000000000002', D3 = 'd1d1d1d1-0000-0000-0000-000000000003', P1 = 'a5a5a5a5-0000-0000-0000-000000000001';
  await d.exec(`insert into auth.users (id, email) values ${[OWN, CO, VIEW, OUT, LIM].map((u, i) => `('${u}', 'p${i}@example.com')`).join(', ')};
    insert into profiles (id, email) values ('${OWN}', 'p0@example.com'), ('${CO}', 'p1@example.com'), ('${VIEW}', 'p2@example.com') on conflict do nothing;
    insert into team_members (user_id, access) values ('${OWN}', 'member'), ('${CO}', 'member'), ('${VIEW}', 'viewer'), ('${LIM}', 'limited') on conflict (user_id) do update set access = excluded.access;
    grant usage on schema auth, public to authenticated; grant select, insert, update, delete on all tables in schema public to authenticated;
    revoke insert, update, delete on team_members, audit_log, client_merges from authenticated;
    insert into applicants (id, full_name, phone, stage, notes, budget_pcm, council, last_inbound_at) values
      ('${K}', 'First Record', null, 'lead', 'First note', null, 'Barnet', '2026-12-01T10:00:00Z'), ('${G}', 'Second Record', '+447700900123', 'viewing', 'Second note', 1100, 'Brent', '2026-12-20T10:00:00Z');
    insert into calls (applicant_id, direction, outcome) values ('${G}', 'outgoing', 'answered'), ('${K}', 'outgoing', 'no_answer');
    insert into deals (id, applicant_id, address, status) values ('${D1}', '${K}', '1 Elm Road', 'sent'), ('${D2}', '${G}', '1 Elm Road', 'viewing'), ('${D3}', '${G}', '2 Oak Lane', 'interested');
    insert into receivables (id, kind, applicant_id, payer, amount, deal_id) values ('${P1}', 'letting_fee', '${K}', '[Provider]', 300, '${D1}'), (gen_random_uuid(), 'letting_fee', '${G}', '[Provider]', 200, '${D3}');
    insert into requests (property_address, client_ids, type, message) values ('1 Elm Road', array['${G}', '${K}']::uuid[], 'availability', 'x'), ('2 Oak Lane', array['${G}']::uuid[], 'availability', 'y');
    insert into tasks (title, due_on, applicant_id) values ('Ask for photos', current_date, '${G}');
    insert into activities (entity_type, entity_id, kind, body) values ('applicant', '${G}', 'note', 'old line'), ('applicant', '${K}', 'note', 'kept line');`);
  const as = async (uid, sql) => {
    await d.exec(`select set_config('request.jwt.sub', '${uid}', false); set role authenticated;`);
    try { return { rows: (await d.query(sql)).rows }; } catch (e) { return { error: e.message }; } finally { await d.exec(`reset role; select set_config('request.jwt.sub', '', false)`); }
  };
  // everything about both clients, except the lines the merge and its undo add and the time a row was last saved
  const picture = async () => JSON.stringify(await Promise.all([`select to_jsonb(a) - 'updated_at' as j from applicants a order by id`, `select to_jsonb(x) as j from calls x order by id`,
    `select to_jsonb(x) - 'updated_at' as j from deals x order by id`, `select to_jsonb(x) - 'updated_at' as j from receivables x order by id`, `select id, array(select unnest(client_ids) order by 1) as c from requests order by id`,
    `select to_jsonb(x) as j from tasks x order by id`, `select to_jsonb(x) as j from activities x where body !~ '^(Merged|Merge undone)' order by id`].map(async (q) => (await d.query(q)).rows)));
  const before = await picture();
  check('0051: a look-only person, a stranger and someone on homes only cannot merge', [VIEW, OUT, LIM].length === 3 && !!(await as(VIEW, `select merge_applicants('${K}', '${G}')`)).error
    && !!(await as(OUT, `select merge_applicants('${K}', '${G}')`)).error && !!(await as(LIM, `select merge_applicants('${K}', '${G}')`)).error && (await picture()) === before);
  const mr = await as(CO, `select merge_applicants('${K}', '${G}')`);
  const merged = (await d.query(`select a.*, (select count(*)::int from calls where applicant_id = a.id) as calls, (select count(*)::int from tasks where applicant_id = a.id) as tasks from applicants a`)).rows;
  check('0051: a co-worker merges; the newer message date is kept and tasks move too', !mr.error && merged.length === 1 && merged[0].calls === 2 && merged[0].tasks === 1 && merged[0].last_inbound_at.toISOString().startsWith('2026-12-20'), JSON.stringify(mr));
  const M = (await as(OWN, `select id, gone->>'full_name' as name from client_merges`)).rows;
  check('0051: only the owner sees merges, and nobody writes them', M.length === 1 && M[0].name === 'Second Record' && (await as(CO, `select * from client_merges`)).rows.length === 0 && !!(await as(OWN, `delete from client_merges`)).error);
  check('0051: only the owner undoes one', /Only the owner/.test((await as(CO, `select keel_undo_merge('${M[0].id}')`)).error ?? ''));
  const un = await as(OWN, `select keel_undo_merge('${M[0].id}')`);
  const after = await picture();
  check('0051: merge then undo leaves both records, their homes, fees, calls, requests, tasks and timelines exactly as they were', !un.error && after === before, un.error ?? (after === before ? '' : `${before}\n${after}`));
  check('0051: undone once only, and the copy is cleared', /already been undone/.test((await as(OWN, `select keel_undo_merge('${M[0].id}')`)).error ?? '') && (await d.query(`select gone from client_merges`)).rows[0].gone === null);
  const told = (await d.query(`select note from audit_log where table_name = 'client_merges' order by id`)).rows.map((r) => r.note).join('|');
  check('0051: the merge and the undo are both in the log', told === 'Merged a duplicate into them|Undid a merge', told);
  // changed since the merge: that answer stays, the rest goes back
  await as(CO, `select merge_applicants('${K}', '${G}')`);
  await as(CO, `update applicants set council = 'Harrow', phone = '+447700900555' where id = '${K}'`);
  const M2 = (await as(OWN, `select id from client_merges where undone_at is null`)).rows[0].id;
  await as(OWN, `select keel_undo_merge('${M2}')`);
  const k2 = (await d.query(`select council, phone, budget_pcm, notes, stage from applicants where id = '${K}'`)).rows[0];
  check('0051: an answer changed since the merge is kept; the rest goes back', k2.council === 'Harrow' && k2.phone === '+447700900555' && k2.budget_pcm === null && k2.notes === 'First note' && k2.stage === 'lead', JSON.stringify(k2));
  // too old, and erased
  await as(CO, `select merge_applicants('${K}', '${G}')`);
  await d.exec(`update client_merges set merged_at = now() - interval '31 days' where undone_at is null`);
  const M3 = (await as(OWN, `select id from client_merges where undone_at is null`)).rows[0].id;
  const old = (await as(OWN, `select keel_undo_merge('${M3}')`)).error ?? '';
  await d.exec(`update client_merges set merged_at = now() where undone_at is null`);
  await d.exec(`create table if not exists keel_backup.applicants_test (id uuid, full_name text); insert into keel_backup.applicants_test values ('${G}', 'Second Record')`);
  await as(OWN, `select keel_erase_client('${K}', 'They asked')`);
  const traces = (await d.query(`select (select count(*)::int from client_merges where kept_id = '${K}') as m, (select count(*)::int from keel_backup.applicants_test) as b, (select count(*)::int from tasks) as t`)).rows[0];
  check('0051: after 30 days it cannot be undone; erasing a client clears the copies of records merged into them', /30 days/.test(old) && traces.m === 0 && traces.b === 0 && traces.t === 0, JSON.stringify({ old, traces }));

  // 0052
  await d.exec(`delete from applicants; insert into applicants (id, full_name) values ('${K}', 'Same Name'), ('${G}', 'Same Name')`);
  const pair = `insert into not_duplicates (applicant_id, other_id) values ('${K}', '${G}') on conflict do nothing returning applicant_id`;
  const said = await as(CO, pair);
  check('0052: said once by a co-worker, seen by the owner; a pair is one row, smaller id first', said.rows?.length === 1 && (await as(CO, pair)).rows?.length === 0 && (await as(OWN, `select * from not_duplicates`)).rows.length === 1
    && !!(await as(CO, `insert into not_duplicates (applicant_id, other_id) values ('${G}', '${K}')`)).error, JSON.stringify(said));

  // 0054: chosen for them but not sent; the old steps still work, anything else is still refused, and a merge keeps the one further on
  await d.exec(`delete from applicants; delete from deals; insert into applicants (id, full_name) values ('${K}', 'Same Name'), ('${G}', 'Same Name');
    insert into deals (applicant_id, address, status) values ('${K}', '1 Test Road', 'added'), ('${G}', '1 Test Road', 'sent'), ('${K}', '2 Test Road', 'sent'), ('${G}', '2 Test Road', 'added'), ('${G}', '3 Test Road', 'added')`);
  const nonsense = (await as(CO, `insert into deals (applicant_id, address, status) values ('${K}', '4 Test Road', 'posted')`)).error ?? '';
  const both = await as(CO, `select merge_applicants('${K}', '${G}')`);
  const after54 = (await d.query(`select string_agg(address || ' ' || status, ', ' order by address) s from deals where applicant_id = '${K}'`)).rows[0].s;
  check('0054: a home can be added without being sent; a merge keeps the one that got further', !both.error && /deals_status_check/.test(nonsense) && after54 === '1 Test Road sent, 2 Test Road sent, 3 Test Road added', `${both.error} ${nonsense} ${after54}`);
  await d.exec(`delete from deals; delete from client_merges; delete from activities; insert into applicants (id, full_name) values ('${G}', 'Same Name')`);

  // 0055: a colour each, most homes first, never the same twice; one already set stays; only the owner changes them
  await d.exec(`alter table providers drop column colour; delete from properties; delete from providers;
    insert into providers (name, tag, active) values ('One', 'ONE', true), ('Two', 'TWO', true), ('Three', 'THREE', false);
    insert into properties (address_line, status, provider_id, source_tag) select 'A' || g, 'void', (select id from providers where tag = 'TWO'), null from generate_series(1, 3) g;
    insert into properties (address_line, status, source_tag) values ('B1', 'void', 'one'), ('B2', 'let', 'ONE');`);
  const sql55 = readFileSync(dir + '0055_provider_colours_offices.sql', 'utf8');
  await d.exec(sql55);
  const coloursNow = async () => (await d.query(`select string_agg(tag || ' ' || coalesce(colour, 'none'), ', ' order by tag) s from providers`)).rows[0].s;
  const first55 = await coloursNow();
  await d.exec(`update providers set colour = '#1D8350' where tag = 'TWO'; insert into providers (name, tag) values ('Four', 'FOUR')`);
  await d.exec(sql55);
  const again55 = await coloursNow();
  check('0055: each provider gets its own colour, most homes first; run again, set ones stay and a new one gets one nobody has',
    first55 === 'ONE #C8368F, THREE #1D8350, TWO #046FC7' && again55 === 'FOUR #046FC7, ONE #C8368F, THREE #1D8350, TWO #1D8350', `${first55} | ${again55}`);
  check('0055: a colour that is not one is refused, and only the owner changes a provider', !!(await as(OWN, `update providers set colour = 'blue' where tag = 'ONE'`)).error
    && !((await as(CO, `update providers set office_postcode = 'N1 1AA' returning 1`)).rows?.length) && (await as(OWN, `update providers set office_postcode = 'N1 1AA' where tag = 'ONE' returning 1`)).rows?.length === 1);

  // every table, for a look-only person, a stranger, someone on homes only and a signed-out visitor
  const cols = (await d.query(`select c.table_name t, c.column_name c, c.data_type y, c.is_nullable = 'NO' and c.column_default is null and c.is_identity = 'NO' as need
    from information_schema.columns c join information_schema.tables x using (table_schema, table_name) where table_schema = 'public' and x.table_type = 'BASE TABLE' order by c.ordinal_position`)).rows;
  const fks = new Map((await d.query(`select conrelid::regclass::text || '.' || (select attname from pg_attribute where attrelid = conrelid and attnum = conkey[1]) k, confrelid::regclass::text t from pg_constraint where contype = 'f'`)).rows.map((r) => [r.k, r.t]));
  const fixed = { 'calls.direction': `'outgoing'`, 'calls.outcome': `'answered'`, 'receivables.kind': `'letting_fee'`, 'requests.type': `'availability'`, 'council_emails.direction': `'sent'`, 'council_emails.kind': `'email'`,
    'client_triage.priority': `'hot'`, 'audit_log.action': `'viewed'`, 'settings.key': `'app'`, 'activities.kind': `'note'`, 'activities.entity_type': `'applicant'`, 'not_duplicates.applicant_id': `'${K}'`, 'not_duplicates.other_id': `'${G}'`,
    'push_keys.id': '1', 'push_subscriptions.user_id': `'${CO}'`, 'deals.status': `'sent'`, 'officer_sends.kind': `'digest'` };
  const tables = [...new Set(cols.map((x) => x.t))];
  const made = [], unmade = [], bad = [], idle = [];
  for (const t of tables) {
    const need = cols.filter((x) => x.t === t && (x.need || fixed[`${t}.${x.c}`]));
    const value = (x) => fixed[`${t}.${x.c}`] ?? (fks.get(`${t}.${x.c}`) === 'applicants' ? `'${K}'` : fks.get(`${t}.${x.c}`) === 'auth.users' ? `'${CO}'`
      : x.y === 'uuid' ? 'gen_random_uuid()' : x.y === 'date' ? 'current_date' : x.y.startsWith('timestamp') ? 'now()' : /int|numeric/.test(x.y) ? '1' : x.y === 'boolean' ? 'true' : x.y === 'jsonb' ? `'{}'` : x.y === 'ARRAY' ? `'{}'` : `'sample'`);
    const row = need.length ? `insert into ${t} (${need.map((x) => x.c).join(', ')}) values (${need.map(value).join(', ')})` : `insert into ${t} default values`;
    const has = async () => (await d.query(`select count(*)::int as n from ${t}`)).rows[0].n;
    if (!(await has())) try { await d.exec(row); } catch (e) { unmade.push(`${t}: ${e.message}`); }
    const total = await has();
    if (total) made.push(t);
    const some = cols.find((x) => x.t === t).c;
    for (const [who, uid] of [['look only', VIEW], ['stranger', OUT], ['homes only', LIM]]) {
      const seen = (await as(uid, `select count(*)::int as n from ${t}`)).rows?.[0]?.n ?? 0;
      if (who !== 'look only' && seen) bad.push(`${who} reads ${t}`);
      // a person's own settings, profile and device are theirs; these rows are someone else's
      const did = [(await as(uid, `update ${t} set ${some} = ${some} returning 1`)).rows?.length ?? 0, (await as(uid, `delete from ${t} returning 1`)).rows?.length ?? 0];
      const put = await as(uid, row);
      const mine = t === 'profiles' && uid === VIEW ? 1 : 0; // their own name
      if (did[0] > mine || did[1] > mine || !put.error) bad.push(`${who} writes ${t} (${did.join(',')}${put.error ? '' : ', insert'})`);
      if (mine) await d.exec(`insert into profiles (id, email) values ('${VIEW}', 'p2@example.com') on conflict do nothing`);
    }
    if ((await has()) < total) bad.push(`${t} lost a row`);
    if (total && ['applicants', 'deals', 'properties', 'receivables', 'tasks', 'not_duplicates', 'calls', 'requests', 'placements', 'officers'].includes(t)
      && !((await as(CO, `update ${t} set ${some} = ${some} returning 1`)).rows?.length)) idle.push(t);
  }
  check(`roles: ${made.length} of ${tables.length} tables tried with a row in each; a look-only person changes none, a stranger and someone on homes only read and change none`, !bad.length && made.length === tables.length, JSON.stringify({ bad, unmade }));
  check('roles: the same changes work for a co-worker, so the test means something', !idle.length, idle.join(', '));
  await d.exec(`set role anon`);
  const open = [];
  for (const t of tables) { try { if ((await d.query(`select count(*)::int as n from ${t}`)).rows[0].n) open.push(t); } catch { /* refused */ } }
  await d.exec(`reset role`);
  check('roles: a signed-out visitor reads no table', !open.length, open.join(', '));
}

// The read-only check of a live database against these files
const liveCheck = readFileSync(new URL('../supabase/checks/live-vs-repo.sql', import.meta.url).pathname, 'utf8');
const NUMBERED = readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).length;
const status = async (d) => Object.fromEntries((await d.query(liveCheck)).rows.map((r) => [r.item, [r.status, r.detail]]));
const full = await status(db);
const numbered = Object.keys(full).filter((k) => /^\d{4}$/.test(k));
check('live check: every migration reads as done on a database that has had them all (data-only ones cannot be told)',
  numbered.length === NUMBERED && numbered.every((k) => full[k][0] === 'done' || (['0003', '0016', '0040', '0042', '0044', '0054'].includes(k) && full[k][0].startsWith('cannot tell'))), JSON.stringify(full));
const behind = await freshDb();
await behind.exec(`alter table properties drop column lha_area; drop table postcode_brma;
  create table eod_reports (id uuid primary key, report_date date, data jsonb);`);
const live = await status(behind);
check('live check: a missing column reads as not run', live['0008']?.[0] === 'NOT RUN' && live['0008'][1] === 'properties.lha_area', JSON.stringify(live['0008']));
check('live check: half of a migration reads as part run, naming what is missing', live['0018']?.[0] === 'PART RUN' && live['0018'][1] === 'postcode_brma', JSON.stringify(live['0018']));
check('live check: a table no migration made is listed with its columns, and RLS off is said', live['not from the repo: eod_reports']?.[0] === 'base table, RLS OFF'
  && live['not from the repo: eod_reports'][1] === 'id, report_date, data', JSON.stringify(live['not from the repo: eod_reports']));

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
