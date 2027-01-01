// Data health, home checks and council contacts: every count is the length of the list it opens.
// Run: npx tsx scripts/test-data-health.ts
import { availabilityOf, daysSinceConfirmed, freshWords, recheckGroups } from '../src/lib/recheck';
import { homesToFix, PROPERTY_FIXES, statusClashes } from '../src/lib/propertyHealth';
import { foundWords, healthChecks, healthScore, HEALTH_GROUPS, HEALTH_LEVELS, keelFacts, missingAnswers, meantPhone, missingMost, namesTwoWays, officersTwice, phoneProblem } from '../src/lib/dataHealth';
import { okKey, okLine, okWords, readOk } from '../src/lib/healthOk';
import type { HealthInput } from '../src/lib/dataHealth';
import { redact, sensitiveIn, TAKEN_OUT } from '../src/lib/sensitive';
import { placementsFrom } from '../src/lib/placements';
import type { Placement } from '../src/lib/placements';
import { contactGaps } from '../src/lib/councilActivity';
import type { CouncilActivity } from '../src/lib/councilActivity';
import { emailsToFix } from '../src/lib/emailsToFix';
import { applyFilters, DEFAULT_FILTERS, filtersFromParams, isActive } from '../src/lib/search';
import { gapsOf } from '../src/lib/prospects';
import { sendables } from '../src/lib/mailer';
import { workload } from '../src/lib/workload';
import { DEFAULT_SETTINGS, setActiveSettings } from '../src/lib/settings';
import { todayIso } from '../src/lib/calls';
import type { Applicant, Deal, Property, Provider, Receivable } from '../src/lib/types';
import type { OfficerRecord } from '../src/lib/councils';
import type { Task } from '../src/lib/tasks';

let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  got ${JSON.stringify(got)}`}`); if (!ok) failed += 1; };
const ago = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const today = todayIso();
let id = 0;
const home = (x: Partial<Property> = {}) => ({ id: `p${++id}`, address_line: `Flat ${id}, 1 Sample Road, London`, postcode: 'HA1 1AA', status: 'void', property_type: 'Studio', bedrooms: 0, rent_pcm: 1200, lha_area: null, provider_id: 'v1', created_at: ago(60), availability_confirmed_at: ago(1), ...x }) as unknown as Property;
const client = (x: Partial<Applicant> = {}) => ({ id: `c${++id}`, full_name: `Test Person ${id}`, stage: 'referred', created_at: ago(3), updated_at: ago(1), assigned_to: 'u1', ...x }) as unknown as Applicant;
const deal = (p: Property, status: string, x: Partial<Deal> = {}) => ({ id: `d${++id}`, applicant_id: 'c1', property_id: p.id, address: p.address_line, status, created_at: ago(5), updated_at: ago(2), ...x }) as unknown as Deal;
const provider = { id: 'v1', tag: 'ONE', name: 'Supplier One', active: true } as unknown as Provider;

// PROP-1
setActiveSettings(DEFAULT_SETTINGS);
check('confirmed 7 days ago is confirmed', availabilityOf(home({ availability_confirmed_at: ago(7) }), today) === 'confirmed');
check('confirmed 8 days ago needs a check', availabilityOf(home({ availability_confirmed_at: ago(8) }), today) === 'check');
check('30 days is still a check, 31 is too long', availabilityOf(home({ availability_confirmed_at: ago(30) }), today) === 'check' && availabilityOf(home({ availability_confirmed_at: ago(31) }), today) === 'long');
check('never confirmed counts from when it was added', availabilityOf(home({ availability_confirmed_at: null, created_at: ago(40) }), today) === 'long');
setActiveSettings({ ...DEFAULT_SETTINGS, availability: { longDays: 0, holdBack: false } });
check('0 days means never too long', availabilityOf(home({ availability_confirmed_at: ago(200) }), today) === 'check');
setActiveSettings(DEFAULT_SETTINGS);
const mix = [home(), home({ availability_confirmed_at: ago(12) }), home({ availability_confirmed_at: null }), home({ status: 'let', availability_confirmed_at: ago(90) })];
const g = recheckGroups(mix, [provider], today);
check('a supplier shows how many of theirs are fresh', g.length === 1 && g[0].available === 3 && g[0].fresh === 1 && g[0].homes.length === 2 && g[0].lastConfirmed === 1, g[0]);
check('in words', freshWords(g[0]) === '1 of 3 confirmed this week (33%)', freshWords(g[0]));
check('none ever confirmed says so', freshWords({ available: 4, fresh: 0, lastConfirmed: null }).endsWith('none ever confirmed'));
check('a supplier with everything fresh is not listed', recheckGroups([home()], [provider], today).length === 0);

// PROP-3: holding stale homes back is a choice, off as standard
const stale = home({ availability_confirmed_at: ago(45) });
const held = () => sendables([stale], today)[0].blockers.filter((b) => b.startsWith('Not confirmed'));
check('off: a stale home still goes out', !DEFAULT_SETTINGS.availability.holdBack && held().length === 0);
setActiveSettings({ ...DEFAULT_SETTINGS, availability: { longDays: 30, holdBack: true } });
check('on: it is held back, with the reason', held()[0] === `Not confirmed as available for ${daysSinceConfirmed(stale, today)} days: ask the supplier`, held());
check('on: one due a check still goes out', sendables([home({ availability_confirmed_at: ago(12) })], today)[0].blockers.every((b) => !b.startsWith('Not confirmed')));
setActiveSettings(DEFAULT_SETTINGS);

// PROP-4
const free = home(), offered = home({ status: 'under_offer' }), empty = home({ status: 'under_offer' }), gone = home(), again = home({ availability_confirmed_at: ago(1) }), let_ = home({ status: 'let' });
gone.availability_confirmed_at = ago(20);
const deals = [deal(free, 'accepted'), deal(offered, 'offered'), deal(gone, 'moved_in', { move_in_on: ago(4).slice(0, 10) } as Partial<Deal>), deal(again, 'moved_in', { move_in_on: ago(30).slice(0, 10) } as Partial<Deal>), deal(let_, 'moved_in')];
const clash = statusClashes([free, offered, empty, gone, again, let_], deals);
check('an accepted offer on an available home: under offer', clash.find((c) => c.property === free)?.to === 'under_offer');
check('under offer with nobody\'s offer: available', clash.find((c) => c.property === empty)?.to === 'void');
check('a client moved in: let', clash.find((c) => c.property === gone)?.to === 'let');
check('one confirmed free since is left alone, and so are the ones that fit', clash.length === 3, clash.map((c) => c.why));

// COU-1
const council = (name: string, homes: number, officers: number, sendable: number, box = false) => ({
  council: { name }, homes: Array(homes).fill({}), officers: Array(officers).fill({}), sendable: Array(sendable).fill({}), unlisted: box ? [{ address: 'lettings@sample.gov.uk', mailbox: true }] : [],
}) as unknown as CouncilActivity;
const gaps = contactGaps([council('A', 2, 0, 0), council('B', 5, 3, 0, true), council('C', 4, 2, 1), council('D', 0, 0, 0)]);
check('homes and nobody to tell, most homes first', gaps.map((x) => x.council.council.name).join() === 'B,A', gaps.length);
check('split into nobody listed and nobody allowed', gaps[0].why === 'not_allowed' && gaps[1].why === 'none');
check('a mailbox written to before is offered', gaps[0].box?.address === 'lettings@sample.gov.uk' && gaps[1].box === null);

// DATA-2
const odd = client({ email: 'first.last@gmial.com' }), fine = client({ email: 'first@example.com' });
check('an email that would not arrive is listed', emailsToFix([odd, fine], []).length === 1);
check('kept as typed, it is not asked again', emailsToFix([odd, fine], [], new Set(['first.last@gmial.com'])).length === 0);

// DATA-1: each count is the list it opens
const people = [odd, fine, client({ assigned_to: null }), client({ stage: 'lost', assigned_to: null } as Partial<Applicant>), client({ stage: 'fee_paid' } as Partial<Applicant>)];
const homes = [...mix, free, offered, empty, gone, again, let_, home({ provider_id: null, source_tag: null } as Partial<Property>), home({ rent_pcm: null }), home({ postcode: null, address_line: 'Somewhere' }), home({ property_type: null, bedrooms: null })];
const twoClients = (ids: string[]) => ({ clients: ids.map((i) => ({ id: i, full_name: 'Test Person' })), keep: { id: ids[0], full_name: 'Test Person' }, reasons: ['same phone'], sure: true }) as unknown as HealthInput['duplicateGroups'][number];
const x: HealthInput = { applicants: people, deals, properties: homes, providers: [provider], officers: [] as OfficerRecord[], placements: [], contactGaps: gaps, today,
  duplicateGroups: [twoClients(['c1', 'c2']), twoClients(['c3', 'c4'])], receivables: [], placementRows: [], contactAt: () => null, inbox: [1, 2, 3].map((i) => ({ id: `b${i}`, status: 'review', created_at: ago(i), source_hint: null })) };
const rows = healthChecks(x);
const n = (key: string) => rows.find((r) => r.key === key)?.items.length;
const opens = (key: string) => filtersFromParams(new URLSearchParams(rows.find((r) => r.key === key)!.href!.split('?')[1]));
check('unassigned: the Pipeline list the link opens', opens('unassigned').owner === 'none' && n('unassigned') === applyFilters(people, opens('unassigned')).filter((a) => !a.assigned_to).length && n('unassigned') === 1, n('unassigned'));
check('missing answers: the Pipeline list the link opens', opens('gaps').missing === '1' && n('gaps') === applyFilters(people, opens('gaps')).filter((a) => gapsOf(a).length > 0).length && n('gaps') === missingAnswers(people).length);
for (const f of PROPERTY_FIXES) check(`${f.label.toLowerCase()}: as many as its list`, n(`home_${f.key}`) === homesToFix(f.key, homes, x).length && rows.find((r) => r.key === `home_${f.key}`)!.href === `/properties?fix=${f.key}`);
check('provider, rent, type and area each find theirs', homesToFix('provider', homes, x).length === 1 && homesToFix('rent', homes, x).length === 1 && homesToFix('type', homes, x).length === 1 && homesToFix('area', homes, x).length >= 1,
  [homesToFix('provider', homes, x).length, homesToFix('rent', homes, x).length, homesToFix('type', homes, x).length, homesToFix('area', homes, x).length]);
check('let and withdrawn homes are never on a list', PROPERTY_FIXES.every((f) => homesToFix(f.key, homes, x).every((p) => p.status !== 'let' && p.status !== 'withdrawn')));
check('a status that does not fit says which would', rows.find((r) => r.key === 'home_status')!.items.every((i) => i.suggest && /^Mark as (available|under offer|let)$/.test(i.suggest.words) && (i.suggest.patch as Partial<Property>).status === statusClashes(homes, deals).find((c) => c.property.id === i.id)!.to));
check('councils split the same way', n('no_contact') === 1 && n('not_allowed') === 1);
check('duplicates, the Bin and emails', n('duplicates') === 2 && n('bin')! + n('bin_week')! === 3 && n('emails') === 1);
check('the plain Pipeline is untouched', DEFAULT_FILTERS.missing === 'any' && filtersFromParams(new URLSearchParams('missing=junk')).missing === 'any');

// TEAM-2
const task = (owner_id: string | null, due_on: string, done_at: string | null = null) => ({ id: `t${++id}`, title: 'Task', due_on, owner_id, done_at }) as unknown as Task;
const load = workload(['u1', 'u2'], [...people, client({ assigned_to: 'gone' })], [], [task('u1', today), task('u1', '2099-01-01'), task(null, today), task('u2', today, ago(0))], () => null);
check('everyone\'s clients add up to every active client', load.reduce((s, r) => s + r.active, 0) === people.filter((a) => isActive(a)).length + 1, load);
check('nobody yet and someone who left both have a line', load.some((r) => r.id === null && r.active === 1 && r.tasks === 1) && load.some((r) => r.id === 'gone' && r.active === 1));
check('only open tasks due by today count', load.find((r) => r.id === 'u1')?.tasks === 1 && load.find((r) => r.id === 'u2')?.tasks === 0);

// ── every check, with the records it is about (31 December 2026) ──
const now = new Date();
const good = (x: Partial<Applicant> = {}) => client({ phone: '07700900123', email: null, council: 'Harrow', household_type: 'single', adults: 1, children: 0, date_of_birth: '1980-01-01', age_band: null, on_uc: true, pip: null, lcwra: true, benefit_cap: 'not_capped', postcode_area: 'HA1',
  next_call_at: '2099-01-01', last_contact_at: ago(2), notes: null, requirements: null, ...x } as Partial<Applicant>);
const fullHome = (x: Partial<Property> = {}) => home({ lha_area: 'North West London', accommodation_type: 'self_contained', floor: 1, has_media: true, property_type: 'Studio', ...x });
const base = (x: Partial<HealthInput> = {}): HealthInput => ({
  applicants: [], deals: [], properties: [], providers: [provider], officers: [], placements: [], contactGaps: [], today, duplicateGroups: [], receivables: [], placementRows: [], contactAt: () => null,
  inbox: [{ id: 'w1', status: 'confirmed', created_at: ago(0.2), source_hint: 'website form' }], lastTick: ago(0.01), lha: { year: '2026 to 2027', rates: { Sample: [500.11, 900.22, 1100.33, 1300.44, 1500.55] }, source: { kind: 'database', url: 'https://www.gov.uk/x', effectiveFrom: '2026-04-01' } }, now, ...x });
const run = (x: Partial<HealthInput>) => healthChecks(base(x));
const found = (x: Partial<HealthInput>, key: string) => run(x).find((c) => c.key === key)!.items;
const ids = (x: Partial<HealthInput>, key: string) => found(x, key).map((i) => i.id);
const only = (x: Partial<HealthInput>) => run(x).filter((c) => c.items.length).map((c) => c.key);

const fineNow = good();
check('a client with nothing wrong is on no list', only({ applicants: [fineNow] }).length === 0, only({ applicants: [fineNow] }));
check('nor is a home with everything recorded', only({ properties: [fullHome()] }).length === 0, only({ properties: [fullHome()] }));
check('nothing wrong scores 100', healthScore(run({ applicants: [fineNow], properties: [fullHome()] }), base({ applicants: [fineNow], properties: [fullHome()] })).score === 100);
const one = (name: string, x: Partial<Applicant>, key: string, n = 1) => { const a = good(x); const got = only({ applicants: [a] }); check(name, n ? got.join() === key : !got.includes(key), got); };
one('no next step', { next_call_at: null }, 'no_step');
one('a next step with no date is its own line', { next_call_at: null, next_step: 'Something private' } as Partial<Applicant>, 'step_undated');
check('and its words are not shown', !JSON.stringify(run({ applicants: [good({ next_call_at: null, next_step: 'Something private' } as Partial<Applicant>)] })).includes('private'));
one('nothing from us logged', { last_contact_at: null, created_at: ago(9) }, 'no_reply');
one('but not in their first day', { last_contact_at: null, created_at: ago(0.5) }, 'no_reply', 0);
check('a contact on the timeline counts', found({ applicants: [good({ last_contact_at: null, created_at: ago(9) })], contactAt: () => ago(1) }, 'no_reply').length === 0);
one('no council', { council: null }, 'council');
const known = found({ applicants: [good({ council: null, officer_email: 'first.last@harrow.gov.uk' })] }, 'council')[0];
check('their officer\'s email says which: a suggestion, not a change', known.suggest?.patch && (known.suggest.patch as Partial<Applicant>).council === 'Harrow' && known.suggest.words === 'Set to Harrow', known);
check('past clients with an officer are kept apart', ids({ applicants: [good({ id: 'gone', stage: 'lost', council: null, officer_email: 'first.last@harrow.gov.uk' })] }, 'council_officer').join() === 'gone' && found({ applicants: [good({ stage: 'lost', council: null, officer_email: 'first.last@harrow.gov.uk' })] }, 'council').length === 0);
one('a phone number with a digit missing', { phone: '0770090012' }, 'phone');
for (const p of ['00447700900123', '07700900123', '+447700900123', '+44 7700 900 123', '020 7946 0123', '+353 85 123 4567', '', null]) check(`"${p ?? 'none'}" is not a problem number`, phoneProblem(p) === null, phoneProblem(p));
for (const p of ['+4477009001', '12345', 'ask her sister', '077009001234', '0044770090012']) check(`"${p}" is`, phoneProblem(p) !== null);
check('the number that was meant, when it is plain', meantPhone('+44 (0)7700 900123') === '+447700900123' && meantPhone('7700900123') === '+447700900123' && meantPhone('0770090012') === null && phoneProblem('7700900123') !== null);
one('born in the future', { date_of_birth: '2090-01-01', age_band: '35_plus' } as Partial<Applicant>, 'birth');
one('born 9 years ago', { date_of_birth: `${now.getFullYear() - 9}-01-01` }, 'birth');
one('older than the age group says', { date_of_birth: '1980-01-01', age_band: 'under_35' } as Partial<Applicant>, 'age_band');
one('single with children', { children: 2 }, 'household');
one('a family with none', { household_type: 'family', children: 0, bedrooms_needed: 2 } as Partial<Applicant>, 'household');
one('a family with two is right', { household_type: 'family', children: 2 }, 'household', 0);
one('on ice with no return date', { iced_at: ago(3) } as Partial<Applicant>, 'ice');
check('and one whose return date has passed', ids({ applicants: [good({ id: 'back', iced_at: ago(30), iced_until: ago(2).slice(0, 10) } as Partial<Applicant>)] }, 'ice').join() === 'back');
one('on ice until a day to come is right', { iced_at: ago(3), iced_until: '2099-01-01' } as Partial<Applicant>, 'ice', 0);
check('lost clients are not chased for any of it', only({ applicants: [good({ stage: 'lost', phone: '12', council: null, next_call_at: null, last_contact_at: null, created_at: ago(90), children: 3 })] }).length === 0);
const inbox = [...base().inbox, { id: 'new', status: 'review', created_at: ago(2), source_hint: null }, { id: 'old', status: 'review', created_at: ago(9), source_hint: null }];
check('the Bin: over a week, and the rest, never both', ids({ inbox }, 'bin_week').join() === 'old' && ids({ inbox }, 'bin').join() === 'new');

// homes
const homeOnly = (name: string, x: Partial<Property>, key: string) => check(name, only({ properties: [fullHome(x)] }).includes(key), only({ properties: [fullHome(x)] }));
homeOnly('no kind of kitchen', { accommodation_type: null }, 'home_kitchen');
homeOnly('no floor', { floor: null }, 'home_floor');
homeOnly('no photos, and it is only tidying', { has_media: false }, 'home_photos');
check('missing photos never hold a home back', run({}).find((c) => c.key === 'home_photos')!.level === 'tidying');
const dup = [fullHome({ address_line: 'Flat 2, 9 Sample Street, London', postcode: 'HA1 1AA' }), fullHome({ address_line: 'Flat 2 9 Sample Street HA1 1AA', postcode: 'HA1 1AA' }), fullHome({ address_line: 'Flat 3, 9 Sample Street, London', postcode: 'HA1 1AA' })];
check('the same address twice, however it is written; not the flat next door', found({ properties: dup }, 'home_twice').length === 1 && found({ properties: dup }, 'home_twice')[0].also!.length === 1, found({ properties: dup }, 'home_twice'));
const vague = found({ properties: [fullHome({ address_line: 'Sample Street, London', postcode: 'HA1 1AA' }), fullHome({ address_line: 'Sample Street, London', postcode: 'HA1 1AA' })] }, 'home_twice');
check('two with no door number could be two homes: it asks for the numbers', vague.length === 1 && /no door number/.test(vague[0].detail) && !/no door number/.test(found({ properties: dup }, 'home_twice')[0].detail), vague);
const rents = [1200, 1250, 1300, 12500].map((rent_pcm) => fullHome({ rent_pcm }));
check('a rent far from the others is asked about, the others are not', ids({ properties: rents }, 'home_odd_rent').join() === rents[3].id, found({ properties: rents }, 'home_odd_rent'));
check('with too few to go by, nothing is said', found({ properties: rents.slice(1) }, 'home_odd_rent').length === 0);

// money
const housed = good({ id: 'h1', stage: 'placed' as Applicant['stage'] });
const row = (rid: string, x = {}) => ({ id: rid, applicant_id: 'h1', deal_id: 'dl', provider_id: 'v1', fee_type: 'incentive', keel_share_pct: 50, invoiced_by: 'keel', split_agreed_in_writing: false, ...x }) as unknown as Placement;
const moved = deal(home(), 'moved_in', { id: 'dl', applicant_id: 'h1' } as Partial<Deal>);
const owed = (x: Partial<Receivable>) => ({ id: `r${++id}`, kind: 'letting_fee', applicant_id: 'h1', deal_id: null, amount: 300, sign_up_on: ago(9).slice(0, 10), due_on: ago(1).slice(0, 10), status: 'due', paid_on: null, ...x }) as unknown as Receivable;
const books = (placementRows: Placement[], receivables: Receivable[] = []) => ({ applicants: [housed], deals: [moved], placementRows, receivables, placements: placementsFrom([moved], placementRows, receivables, [provider]) });
check('placed with no record', ids(books([]), 'placed_none').join() === 'h1');
check('two records for one client, both of them named', found(books([row('p1'), row('p2')]), 'placed_twice')[0].also!.join() === 'p1,p2' && found(books([row('p1')]), 'placed_twice').length === 0);
check('a record on no move-in is found; one that is, or is one of two, is not', ids({ ...books([row('p1', { deal_id: null })]), placements: [] }, 'placed_loose').join() === 'h1' && found(books([row('p1')]), 'placed_loose').length === 0 && found(books([row('p1'), row('p2', { deal_id: null })]), 'placed_loose').length === 0);
check('no fee or incentive amount', found(books([row('p1')]), 'no_amount').length === 1 && found(books([row('p1')], [owed({})]), 'no_amount').length === 0);
check('no split in writing', found(books([row('p1')]), 'no_split_written').length === 1 && found(books([row('p1', { split_agreed_in_writing: true })]), 'no_split_written').length === 0);
check('paid with no date, owed with no due date, declined ones left alone', found(books([], [owed({ status: 'paid' })]), 'paid_undated').length === 1 && found(books([], [owed({ due_on: null })]), 'owed_undated').length === 1 && found(books([], [owed({ due_on: null, status: 'declined' })]), 'owed_undated').length === 0);
check('one still waiting for sign up owes nothing yet', found(books([], [owed({ due_on: null, sign_up_on: null })]), 'owed_undated').length === 0);

// councils
const officer = (x: Partial<OfficerRecord>) => ({ id: `o${++id}`, name: `Officer Sample${id}`, email: `o${id}@harrow.gov.uk`, council: 'Harrow', status: 'active', ...x }) as OfficerRecord;
const same = [officer({ name: 'First Last', email: 'first.last@harrow.gov.uk' }), officer({ name: 'First Last', email: 'f.last@harrow.gov.uk' }), officer({ name: 'First Last', email: 'first.last@brent.gov.uk', council: 'Brent' })];
check('an officer listed twice; the same name at another council is someone else', officersTwice(same).length === 1 && officersTwice(same)[0].length === 2);
check('the same email twice', officersTwice([officer({ email: 'a@harrow.gov.uk' }), officer({ email: 'A@harrow.gov.uk ' })]).length === 1);
check('a spare record marked as left is tidied away: not twice, and not a leaver', officersTwice([same[0], { ...same[1], status: 'left' } as OfficerRecord]).length === 0 && found({ officers: [same[0], { ...same[1], status: 'left' } as OfficerRecord] }, 'officer_left').length === 0);
check('bounced and left', found({ officers: [officer({ status: 'bounced' }), officer({ status: 'left' }), officer({})] }, 'officer_bounced').length === 1 && found({ officers: [officer({ status: 'left' })] }, 'officer_left').length === 1);
const ways = namesTwoWays([officer({}), officer({ council: 'London Borough of Harrow' }), officer({}), officer({ council: 'Brent' })]);
check('a council written two ways, the usual one first', ways.length === 1 && ways[0].council === 'Harrow' && ways[0].ways.join('|') === 'Harrow|London Borough of Harrow', ways);

// Keel itself
check('all well: nothing to say, and the facts are there', keelFacts(base()).length === 3 && keelFacts(base()).every((f) => !f.wrong && f.words), keelFacts(base()));
const spring = new Date(2027, 3, 1, 9);
check('new rates are due from 1 April, not before', !!keelFacts(base({ now: spring })).find((f) => f.key === 'lha')!.wrong && !keelFacts(base({ now: new Date(2027, 2, 31, 9) })).find((f) => f.key === 'lha')!.wrong);
check('the website quiet for 4 days, the checks for 3 hours', only({ inbox: [{ ...base().inbox[0], created_at: ago(4) }] }).join() === 'keel_website' && only({ lastTick: ago(3 / 24) }).join() === 'keel_checks');
check('checks that have not loaded yet are not called stopped', only({ lastTick: undefined }).length === 0);

// numbers that should not be kept: every number here is made up
const kinds = (t: string) => sensitiveIn(t).map((k) => k.kind).join();
check('National Insurance', kinds('NI is QQ123456C') === '' && kinds('NI is AB 12 34 56 C') === 'ni' && kinds('ab123456c') === 'ni');
check('passport, only with the word beside it', kinds('Passport no 123456789') === 'passport' && kinds('ref 123456789') === '');
check('card, by its own sum', kinds('card 4111 1111 1111 1111') === 'card' && kinds('4111 1111 1111 1112') === '' && kinds('call +447700900123 or 07700 900123 07700 900456') === '');
check('sort code and account', kinds('sort code 12-34-56 account 12345678') === 'sort_code,account' && kinds('12-34-56 12345678') === 'sort_code,account' && kinds('moved in 12-10-26') === '');
check('ordinary notes are left alone', ['UC £1,250 pcm, born 01/02/1980', 'Flat 12, HA1 2AB, ref 20261231', 'budget 1200 to 1300', ''].every((t) => kinds(t) === ''));
const dirty = ['Her NI is AB 12 34 56 C, call after 5', 'Passport no 123456789 seen', 'card 4111 1111 1111 1111 exp 04/27', 'sort code 12-34-56 account 12345678', '12-34-56 12345678', 'UC £1,250, call 07700 900123'];
const clean = dirty.map(redact);
check('taken out, nothing is left to find and the other words stay', clean.every((t) => sensitiveIn(t).length === 0) && clean[0] === `Her NI is ${TAKEN_OUT}, call after 5` && clean[1] === `Passport no ${TAKEN_OUT} seen` && clean[2] === `card ${TAKEN_OUT} exp 04/27` && !/\d{6}|12-34/.test(clean[3] + clean[4]) && clean[5] === dirty[5], clean);
const secret = 'AB123456C', leaky = good({ notes: `Her NI is ${secret}`, requirements: 'sort code 12-34-56' });
const lines = [{ entity_type: 'applicant', entity_id: leaky.id, body: 'WhatsApp: card 4111 1111 1111 1111' }];
const caught = found({ applicants: [leaky, good()], notes: lines }, 'sensitive');
check('it says whose and what kind', caught.length === 1 && caught[0].id === leaky.id && /National Insurance number/.test(caught[0].detail) && /sort code/.test(caught[0].detail) && /bank card/.test(caught[0].detail), caught);
check('and never the number', !/123456|12-34|4111/.test(JSON.stringify(caught)) && !/123456|12-34|4111/.test(okLine({ key: 'sensitive', label: 'Numbers' }, caught[0])));

// "That's right"
const odd2 = good({ phone: '12345' });
const asked = run({ applicants: [odd2] }).find((c) => c.key === 'phone')!;
const said = readOk({ entity_type: 'applicant', entity_id: odd2.id, body: okLine(asked, asked.items[0]) });
check('it reads back as the same thing', said === okKey('phone', asked.items[0]), said);
check('and is not asked again', found({ applicants: [odd2], ok: new Set([said!]) }, 'phone').length === 0);
check('until the answer changes', found({ applicants: [{ ...odd2, phone: '123456' } as Applicant], ok: new Set([said!]) }, 'phone').length === 1);
check('the timeline reads it without Keel\'s own mark', okWords(okLine(asked, asked.items[0])) === 'Checked on Data health, and right as it is: Phone number that would not work');
const spelt = run({ officers: [officer({}), officer({ council: 'London Borough of Harrow' })] }).find((c) => c.key === 'council_names')!;
check('a council has no record of its own: it is known by its mark, whoever says it', readOk({ entity_type: 'council', entity_id: 'whoever', body: okLine(spelt, spelt.items[0]) }) === okKey('council_names', spelt.items[0]));
check('the line never holds the answer', !okLine(asked, asked.items[0]).includes('12345'));
check('only where Keel could be wrong', run({}).filter((c) => c.mayBeRight).every((c) => !['no_step', 'gaps', 'bin', 'home_rent', 'keel_lha'].includes(c.key)));

// the score, and 600 clients
const bad = good({ on_uc: null, next_call_at: null });
const s = (applicants: Applicant[], properties: Property[] = []) => healthScore(run({ applicants, properties }), base({ applicants, properties }));
check('one costing and one slowing: 70 off that client', s([bad]).groups[0].score === 30, s([bad]).groups[0]);
check('fixing one thing moves it', s([good({ next_call_at: null })]).groups[0].score === 80);
check('a client being housed counts far more than a lost one', s([good(), { ...odd2, stage: 'lost', email: null } as Applicant]).groups[0].score === 100 && s([fineNow, bad]).groups[0].score < 70);
check('clients and homes weigh the most', s([bad]).score < 75 && s([], [fullHome({ rent_pcm: null, rent_text: null })]).score < 90);
check('five bars, and their things to fix add up', s([bad], [fullHome({ floor: null })]).groups.length === HEALTH_GROUPS.length && s([bad], [fullHome({ floor: null })]).groups.reduce((t, g) => t + g.toFix, 0) === s([bad], [fullHome({ floor: null })]).toFix);
{
  const cost = s([bad], [fullHome({ floor: null })]).cost, noted = [...cost.values()].reduce((t, v) => t + v, 0);
  check('what each check costs the score is known, and only for the ones that found something', noted > 0 && noted <= 100 && [...cost.values()].every((v) => v > 0) && !cost.has('bin'), [...cost]);
  check('answers matching needs cost more than a floor nobody wrote down', (cost.get('gaps') ?? 0) > (cost.get('home_floor') ?? 99), [...cost]);
}
const crowd = Array.from({ length: 600 }, (_, i) => good({ phone: i % 40 ? '07700900123' : '123', on_uc: i % 3 ? true : null, next_call_at: i % 5 ? null : '2099-01-01', notes: i % 7 ? 'Looking for a studio in Harrow, on UC' : null, stage: (i % 4 ? 'referred' : 'lost') as Applicant['stage'] }));
const stock = Array.from({ length: 110 }, (_, i) => fullHome({ floor: i % 3 ? 1 : null }));
const start = performance.now();
const big = run({ applicants: crowd, properties: stock });
const took = performance.now() - start;
check(`600 clients and 110 homes checked quickly (${took.toFixed(0)} ms)`, took < 900);
check('every key once, every check with a level, a label and a reason', new Set(big.map((c) => c.key)).size === big.length && big.every((c) => HEALTH_LEVELS.some((l) => l.key === c.level) && c.label && c.why && /^[a-z_]+$/.test(c.key)), big.map((c) => c.key));
const BEFORE = ['bin', 'gaps', 'duplicates', 'emails', 'unassigned', ...PROPERTY_FIXES.map((f) => `home_${f.key}`), 'splits', 'signups', 'no_contact', 'not_allowed'];
check('every check can be said as a sentence, for one and for more', big.every((c) => [1, 2].every((n) => { const w = foundWords({ ...c, items: Array.from({ length: n }, () => ({}) as never) }); return !w.includes(':') && (c.key.startsWith('keel_') ? /^The /.test(w) : w.startsWith(`${n} `)); })), big.map((c) => foundWords({ ...c, items: [{} as never] })).filter((w) => w.includes(':')));
check('and reads right', foundWords({ key: 'gaps', label: '', items: [{} as never] }) === '1 client is missing an answer' && foundWords({ key: 'gaps', label: '', items: Array.from({ length: 1046 }, () => ({}) as never) }) === '1,046 clients are missing an answer');
check('the checks it had before are all still there', BEFORE.every((k) => big.some((c) => c.key === k)), BEFORE.filter((k) => !big.some((c) => c.key === k)));
check('no em dashes in any of the words', !/\u2014/.test(JSON.stringify(big.map((c) => [c.label, c.why])) + JSON.stringify(HEALTH_LEVELS)));
check('missing most, biggest first', missingMost(big).every((c, i, all) => c.items.length > 0 && (i === 0 || c.items.length <= all[i - 1].items.length)));

console.log(failed ? `\n${failed} FAILED` : '\nAll data health checks pass');
process.exit(failed ? 1 : 0);
