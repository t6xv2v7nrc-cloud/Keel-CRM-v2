// Data health, home checks and council contacts: every count is the length of the list it opens.
// Run: npx tsx scripts/test-data-health.ts
import { availabilityOf, daysSinceConfirmed, freshWords, recheckGroups } from '../src/lib/recheck';
import { homesToFix, PROPERTY_FIXES, statusClashes } from '../src/lib/propertyHealth';
import { healthRows, missingAnswers } from '../src/lib/dataHealth';
import type { HealthInput } from '../src/lib/dataHealth';
import { contactGaps } from '../src/lib/councilActivity';
import type { CouncilActivity } from '../src/lib/councilActivity';
import { emailsToFix } from '../src/lib/emailsToFix';
import { applyFilters, DEFAULT_FILTERS, filtersFromParams, isActive } from '../src/lib/search';
import { gapsOf } from '../src/lib/prospects';
import { sendables } from '../src/lib/mailer';
import { workload } from '../src/lib/workload';
import { DEFAULT_SETTINGS, setActiveSettings } from '../src/lib/settings';
import { todayIso } from '../src/lib/calls';
import type { Applicant, Deal, Property, Provider } from '../src/lib/types';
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
const x: HealthInput = { applicants: people, deals, properties: homes, providers: [provider], officers: [] as OfficerRecord[], placements: [], duplicates: 2, binWaiting: 3, contactGaps: gaps, today };
const rows = healthRows(x);
const n = (key: string) => rows.find((r) => r.key === key)?.count;
const opens = (key: string) => filtersFromParams(new URLSearchParams(rows.find((r) => r.key === key)!.href.split('?')[1]));
check('unassigned: the Pipeline list the link opens', opens('unassigned').owner === 'none' && n('unassigned') === applyFilters(people, opens('unassigned')).filter((a) => !a.assigned_to).length && n('unassigned') === 1, n('unassigned'));
check('missing answers: the Pipeline list the link opens', opens('gaps').missing === '1' && n('gaps') === applyFilters(people, opens('gaps')).filter((a) => gapsOf(a).length > 0).length && n('gaps') === missingAnswers(people).length);
for (const f of PROPERTY_FIXES) check(`${f.label.toLowerCase()}: as many as its list`, n(`home_${f.key}`) === homesToFix(f.key, homes, x).length && rows.find((r) => r.key === `home_${f.key}`)!.href === `/properties?fix=${f.key}`);
check('provider, rent, type and area each find theirs', homesToFix('provider', homes, x).length === 1 && homesToFix('rent', homes, x).length === 1 && homesToFix('type', homes, x).length === 1 && homesToFix('area', homes, x).length >= 1,
  [homesToFix('provider', homes, x).length, homesToFix('rent', homes, x).length, homesToFix('type', homes, x).length, homesToFix('area', homes, x).length]);
check('let and withdrawn homes are never on a list', PROPERTY_FIXES.every((f) => homesToFix(f.key, homes, x).every((p) => p.status !== 'let' && p.status !== 'withdrawn')));
check('councils split the same way', n('no_contact') === 1 && n('not_allowed') === 1);
check('duplicates, the Bin and emails', n('duplicates') === 2 && n('bin') === 3 && n('emails') === 1);
check('the plain Pipeline is untouched', DEFAULT_FILTERS.missing === 'any' && filtersFromParams(new URLSearchParams('missing=junk')).missing === 'any');

// TEAM-2
const task = (owner_id: string | null, due_on: string, done_at: string | null = null) => ({ id: `t${++id}`, title: 'Task', due_on, owner_id, done_at }) as unknown as Task;
const load = workload(['u1', 'u2'], [...people, client({ assigned_to: 'gone' })], [], [task('u1', today), task('u1', '2099-01-01'), task(null, today), task('u2', today, ago(0))], () => null);
check('everyone\'s clients add up to every active client', load.reduce((s, r) => s + r.active, 0) === people.filter((a) => isActive(a)).length + 1, load);
check('nobody yet and someone who left both have a line', load.some((r) => r.id === null && r.active === 1 && r.tasks === 1) && load.some((r) => r.id === 'gone' && r.active === 1));
check('only open tasks due by today count', load.find((r) => r.id === 'u1')?.tasks === 1 && load.find((r) => r.id === 'u2')?.tasks === 0);

console.log(failed ? `\n${failed} FAILED` : '\nAll data health checks pass');
process.exit(failed ? 1 : 0);
