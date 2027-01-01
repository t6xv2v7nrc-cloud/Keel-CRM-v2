// The Buckets Pipeline: everyone still being housed is in exactly one bucket, and they add up to the counts.
// Every person here is made up. Run: npx tsx scripts/test-buckets.ts
import { addsUp, BUCKET_ORDER, BUCKETS, bucketHint, bucketsOf, mainButton, owedToday, placeOf, quietOf, quietWords, sortPlaced, startWith, tierSplit } from '../src/lib/buckets';
import type { BucketKey, Placed } from '../src/lib/buckets';
import { clientCounts } from '../src/lib/counts';
import { triageOf } from '../src/lib/triage';
import { DEFAULT_SETTINGS, setActiveSettings } from '../src/lib/settings';
import { stillToHouse } from '../src/lib/search';
import type { Applicant, Deal } from '../src/lib/types';

let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  got ${JSON.stringify(got)}`}`); if (!ok) failed += 1; };
setActiveSettings(DEFAULT_SETTINGS);

const now = new Date(2026, 11, 16, 11); // a Wednesday
const ago = (d: number, h = 0) => new Date(now.getTime() - d * 86_400_000 - h * 3_600_000).toISOString();
const day = (n: number) => { const d = new Date(2026, 11, 16 + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let id = 0;
const client = (x: Partial<Applicant> = {}): Applicant => ({
  id: `c${++id}`, full_name: `Test Person ${String(id).padStart(3, '0')}`, stage: 'referred', phone: '07700900123', email: null, date_of_birth: '1980-01-01', adults: 1, children: 0, household_type: 'single',
  notes: null, requirements: null, on_uc: true, pip: null, lcwra: true, benefit_cap: 'not_capped', postcode_area: 'HA1', age_band: '35_plus', council: 'Harrow', referring_borough: null, tier: 2, tier_locked: true,
  officer_name: null, officer_email: null, officer_phone: null, nominated_at: null, officer_replied_at: null, next_call_at: null, next_step: null, iced_at: null, iced_until: null,
  last_contact_at: null, last_inbound_at: null, last_outreach_at: null, outreach_status: null, created_at: ago(3), updated_at: ago(3), stage_changed_at: null, ...x,
}) as unknown as Applicant;
const deal = (a: Applicant, status: Deal['status'], x: Partial<Deal> = {}): Deal => ({ id: `d${++id}`, applicant_id: a.id, property_id: 'p1', address: 'Flat 1, 1 Sample Road', status, viewing_at: null, move_in_on: null,
  fell_through_reason: null, viewing_outcome: null, outcome_at: null, outcome_sent_to_officer_at: null, created_at: ago(5), updated_at: ago(2), ...x }) as unknown as Deal;
const where = (a: Applicant, deals: Deal[] = [], x = {}) => placeOf(a, deals, { now, ...x });
const is = (name: string, a: Applicant, want: BucketKey | null, deals: Deal[] = [], x = {}) => { const p = where(a, deals, x); check(name, (p?.bucket ?? null) === want, p && [p.bucket, p.why]); return p; };

// ── the order, first match wins ──
is('a new client with every answer is ready to match', client(), 'ready');
is('nobody knows who is moving in: missing info', client({ household_type: null, bedrooms_needed: 2 }), 'missing');
is('UC not known holds nobody up', client({ on_uc: null }), 'ready');
is('PIP, the cap or their age not known holds nobody up', client({ pip: null, lcwra: null, benefit_cap: null, age_band: null, date_of_birth: null }), 'ready');
is('nor the area', client({ postcode_area: null, council: null }), 'ready');
check('their card says what to check', where(client({ benefit_cap: null, lcwra: null, pip: null }))!.why === 'Check before a viewing: benefit cap, PIP or LCWRA', where(client({ benefit_cap: null, lcwra: null, pip: null }))!.why);
is('one quiet for 30 days has cooled off, whatever is missing', client({ created_at: ago(34), on_uc: null }), 'cooled');
is('29 days is not yet', client({ created_at: ago(29) }), 'ready');
is('a next step still to come: not cooled off', client({ created_at: ago(60), next_call_at: day(3) }), 'ready');
is('a next step due today is do today', client({ next_call_at: day(0) }), 'today');
check('one that is past its day is late, and says when', is('one past its day is do today', client({ next_call_at: day(-4), next_step: 'Something private' }), 'today')!.late);
check('the words of a next step are never shown', !where(client({ next_call_at: day(-4), next_step: 'Something private' }))!.why.includes('private'));
is('on ice comes before everything', client({ iced_at: ago(5), next_call_at: day(-4) }), 'ice');
is('back from ice today is not on ice', client({ iced_at: ago(20), iced_until: day(0), created_at: ago(3) }), 'ready');
is('housed and lost are in no bucket', client({ stage: 'placed' as Applicant['stage'] }), null);
is('lost too', client({ stage: 'lost' }), null);

// an officer owed a first reply, and a viewing whose outcome is owed
const nominated = client({ officer_name: 'First Last', officer_email: 'first.last@example.gov.uk', nominated_at: ago(1) });
is('an officer owed a first reply is do today', nominated, 'today');
is('one replied to is not', { ...nominated, officer_replied_at: ago(0, 20) }, 'ready');
const seen = client();
is('a viewing that has been and gone is to record today', seen, 'today', [deal(seen, 'viewing', { viewing_at: ago(1) })]);

// in play
const p1 = client({ created_at: ago(60) });
check('a viewing booked is in play, even after a long quiet', is('viewing booked', p1, 'play', [deal(p1, 'viewing', { viewing_at: new Date(2026, 11, 18, 15).toISOString() })])!.why === 'Viewing booked for Fri 18 Dec', where(p1, [deal(p1, 'viewing', { viewing_at: new Date(2026, 11, 18, 15).toISOString() })])?.why);
is('an offer is in play', p1, 'play', [deal(p1, 'offered', { updated_at: ago(50) })]);
const p2 = client({ created_at: ago(60), last_outreach_at: ago(4) });
is('sent a home this week: in play', p2, 'play', [deal(p2, 'sent', { updated_at: ago(4) })]);
is('sent one long ago and quiet since: cooled off', { ...p2, last_outreach_at: ago(45) }, 'cooled', [deal(p2, 'sent', { updated_at: ago(45) })]);
is('a home added by hand but never sent does not count', client(), 'ready', [deal(client(), 'added')]);
is('a stage left at viewing, with every home fallen through and nothing since', client({ stage: 'viewing', created_at: ago(70), last_contact_at: ago(40) }), 'cooled', [deal(client(), 'fell_through')]);
is('a stage at offer with no home recorded is in play', client({ stage: 'offer' }), 'play');

// messages from clients: counted only when they are given
const wrote = client({ last_inbound_at: ago(2) });
is('a message waiting is ready as standard', wrote, 'ready');
is('and do today when those count', wrote, 'today', [], { waiting: new Set([wrote.id]) });

// ── quiet: how long, and which of the two things it says ──
const never = client({ created_at: ago(34) });
check('nobody has answered: it says so', where(never)!.why === 'No reply from us logged, 34 days', where(never)!.why);
const spoke = client({ created_at: ago(90), last_contact_at: ago(34) });
check('spoken to, then quiet: it says that', where(spoke)!.why === 'Quiet for 34 days', where(spoke)!.why);
check('they wrote last, we never did: still no reply from us', quietOf(client({ created_at: ago(90), last_inbound_at: ago(31) }), null, now).words === 'No reply from us logged, 31 days');
check('a contact on the timeline counts, the newest of all wins', quietOf(client({ last_inbound_at: ago(9), last_outreach_at: ago(20) }), ago(6), now).days === 6 && quietOf(client({ last_inbound_at: ago(2) }), ago(6), now).days === 2);
check('the day they were referred, when that is known', quietOf(client({ created_at: ago(3), nominated_at: ago(40) }), null, now).days === 40);
check('a time still to come is not counted', quietOf(client({ created_at: ago(50), last_contact_at: day(9) }), null, now).days === 50);
check('one day, and today', quietWords(1, true) === 'Quiet for 1 day' && quietWords(0, true) === 'In touch today' && quietWords(1, false) === 'No reply from us logged, 1 day');
// a warm-up try is hearing from us, but not a conversation: they stay cooled off until they answer
const tried = client({ created_at: ago(40), last_contact_at: ago(1) });
const q = quietOf(tried, null, now, [{ at: ago(1) }]);
check('a warm-up does not start the count again', q.days === 40 && q.heard && q.words === 'Quiet for 40 days', q);
is('so they stay in cooled off', tried, 'cooled', [], { tries: new Map([[tried.id, [{ at: ago(1) }]]]) });
is('until they write back', { ...tried, last_inbound_at: ago(0, 2) }, 'ready', [], { tries: new Map([[tried.id, [{ at: ago(1) }]]]) });
is('or a next step is booked', { ...tried, next_call_at: day(2) }, 'ready', [], { tries: new Map([[tried.id, [{ at: ago(1) }]]]) });
check('the number of days is a setting', where(client({ created_at: ago(22) }), [], { quietDays: 21 })!.bucket === 'cooled' && where(client({ created_at: ago(34) }), [], { quietDays: 45 })!.bucket === 'ready');

// ── 600 clients of every kind: nobody missing, nobody in two ──
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const some = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
const crowd: Applicant[] = [], theirs: Deal[] = [];
for (let i = 0; i < 600; i += 1) {
  const a = client({
    stage: some(['lead', 'referred', 'referred', 'referred', 'viewing', 'offer', 'placed', 'fee_paid', 'lost', 'lost'] as Applicant['stage'][]), created_at: ago(Math.floor(rnd() * 90)), tier: some([1, 2, 3]),
    iced_at: rnd() < 0.06 ? ago(4) : null, next_step: 'Call back', iced_until: some([null, day(-2), day(0), day(1), day(9)]), next_call_at: rnd() < 0.12 ? day(Math.floor(rnd() * 12) - 6) : null,
    last_contact_at: rnd() < 0.3 ? ago(Math.floor(rnd() * 60)) : null, last_inbound_at: rnd() < 0.8 ? ago(Math.floor(rnd() * 60)) : null, on_uc: rnd() < 0.4 ? null : true, household_type: rnd() < 0.2 ? null : 'single', date_of_birth: rnd() < 0.5 ? null : '1980-01-01', age_band: null,
    ...(rnd() < 0.1 ? { officer_name: 'First Last', officer_email: 'first.last@example.gov.uk', nominated_at: ago(Math.floor(rnd() * 20)), officer_replied_at: some([null, ago(1)]) } : {}),
  });
  crowd.push(a);
  if (rnd() < 0.35) theirs.push(deal(a, some(['added', 'sent', 'interested', 'viewing', 'viewed', 'offered', 'accepted', 'fell_through'] as Deal['status'][]), { updated_at: ago(Math.floor(rnd() * 60)), viewing_at: some([null, ago(2), ago(20), new Date(2026, 11, 20, 12).toISOString()]) }));
}
const t0 = performance.now();
const b = bucketsOf(crowd, { deals: theirs, now });
const first = performance.now() - t0;
const counts = clientCounts(crowd, now);
check('they add up to active plus on ice', addsUp(b, crowd, now) && b.total === counts.active + counts.iced, [b.total, counts]);
const seenIds = BUCKET_ORDER.flatMap((k) => b.by[k].map((p) => p.applicant.id));
check('nobody is in two', new Set(seenIds).size === seenIds.length);
check('nobody is missing', crowd.filter((a) => stillToHouse(a)).every((a) => b.of.has(a.id)) && seenIds.length === b.total);
check('nobody housed or lost is there', crowd.filter((a) => !stillToHouse(a)).every((a) => !b.of.has(a.id)));
check('every bucket has someone in this crowd', BUCKET_ORDER.every((k) => b.by[k].length > 0), BUCKET_ORDER.map((k) => [k, b.by[k].length]));
for (const n of [21, 30, 45]) check(`they add up at ${n} days`, addsUp(bucketsOf(crowd, { deals: theirs, now, quietDays: n }), crowd, now));
check('fewer cool off the longer you wait', [21, 30, 45].map((n) => bucketsOf(crowd, { deals: theirs, now, quietDays: n }).by.cooled.length).every((n, i, all) => i === 0 || n <= all[i - 1]));
check(`600 clients sorted quickly (${first.toFixed(0)} ms)`, first < 400);
// anyone triage calls late is in Do today, on ice aside, and the other way round
const dealsOf = (a: Applicant) => theirs.filter((d) => d.applicant_id === a.id);
const disagree = [...b.of.values()].filter((p) => p.bucket !== 'ice' && triageOf(p.applicant, { properties: [], deals: dealsOf(p.applicant), now }).late !== p.late);
check('it agrees with triage on who is late', disagree.length === 0, disagree.slice(0, 3).map((p) => [p.bucket, p.why, p.late]));
const owes = [...b.of.values()].filter((p) => p.bucket === 'today');
check('and with what triage says to do about them', owes.every((p) => triageOf(p.applicant, { properties: [], deals: dealsOf(p.applicant), now }).next !== null) && owes.every((p) => owedToday(p.applicant, dealsOf(p.applicant), now).length > 0));

// ── inside one ──
const cooled = b.by.cooled;
const byQuiet = sortPlaced(cooled, 'quiet');
check('quiet longest first', byQuiet.every((p, i) => i === 0 || p.quiet.days <= byQuiet[i - 1].quiet.days));
const heat = new Map(cooled.map((p, i) => [p.applicant.id, i % 7]));
const best = sortPlaced(cooled, 'best', (a) => heat.get(a.id)!);
check('best bets first', best.every((p, i) => i === 0 || heat.get(p.applicant.id)! <= heat.get(best[i - 1].applicant.id)!) && best.length === cooled.length);
check('the same order every time', sortPlaced([...cooled].reverse(), 'best', (a) => heat.get(a.id)!).map((p) => p.applicant.id).join() === best.map((p) => p.applicant.id).join());
check('the tier bar adds up', BUCKET_ORDER.every((k) => tierSplit(b.by[k]).reduce((s, t) => s + t.n, 0) === b.by[k].length));
check('each bucket has a name, a plain line and one button', BUCKETS.length === 6 && BUCKETS.every((x) => bucketHint(x.key) && mainButton({ bucket: x.key, owes: null })) && bucketHint('cooled', 45) === 'Quiet for 45 days or more' && mainButton({ bucket: 'cooled', owes: null }) === 'Warm up');
check('Do today says what is next', mainButton({ bucket: 'today', owes: 'record' }, 'record') === 'Record the viewing' && mainButton({ bucket: 'today', owes: 'step' }) === 'Do the next step' && mainButton({ bucket: 'today', owes: 'message' }, 'send') === 'Reply to them');
const words = [...b.of.values()].map((p) => p.why).join(' ') + BUCKETS.map((x) => bucketHint(x.key)).join(' ');
check('no em dashes, and nothing private', !/\u2014/.test(words) && !/Sample Road|Call back/.test(words));

// ── What to start with ──
const lot = (n: number, late = 0) => Array.from({ length: n }, (_, i) => ({ late: i < late })) as unknown as Placed[];
const start = (h: Partial<Record<BucketKey, Placed[]>>) => startWith(new Map(Object.entries(h)) as Map<BucketKey, Placed[]>);
check('what is late comes first, and the button says how many', start({ today: lot(12, 8), ready: lot(4) })?.words === 'Start with the 8 late' && start({ today: lot(3, 1) })?.words === 'Start with the one that is late');
check('then today, then whoever is ready, missing info, cooled off', start({ today: lot(2), ready: lot(4) })?.bucket === 'today' && start({ ready: lot(4), cooled: lot(9) })?.bucket === 'ready' && start({ missing: lot(1), cooled: lot(9) })?.bucket === 'missing' && start({ cooled: lot(9) })?.bucket === 'cooled');
check('with nobody to start with there is no button', start({ ice: lot(2) }) === null && start({}) === null);

console.log(failed ? `\n${failed} FAILED` : '\nAll bucket checks pass');
process.exit(failed ? 1 : 0);
