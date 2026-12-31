// Warm up: where a client who has cooled off stands, what is still to do, the drafts, and closing.
// Every person here is made up. Run: npx tsx scripts/test-warm-up.ts
import { closeCheck, closedEarly, nextTry, NO_STEPS, officerQuietEmail, officerTold, readTry, realContacts, stockFor, sureAbout, triesOf, tryNote, tryWhat, warmQuestions, warmUp, warmUpText } from '../src/lib/warmUp';
import type { Line, Stock } from '../src/lib/warmUp';
import { placeOf } from '../src/lib/buckets';
import { noteActivity } from '../src/lib/contacts';
import { CLOSE_REASONS } from '../src/lib/closeReferral';
import { askedNote } from '../src/lib/askInfo';
import { propertiesText } from '../src/lib/whatsapp';
import { rateFor } from '../src/lib/lha';
import { DEFAULT_SETTINGS, setActiveSettings } from '../src/lib/settings';
import type { RuleProperty } from '../src/lib/matchRules';
import type { Applicant, Deal } from '../src/lib/types';

let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  got ${JSON.stringify(got)}`}`); if (!ok) failed += 1; };
setActiveSettings(DEFAULT_SETTINGS);

const now = new Date(2026, 11, 16, 11);
const at = (daysAgo: number, h = 11) => new Date(2026, 11, 16 - daysAgo, h).toISOString();
let id = 0;
const client = (x: Partial<Applicant> = {}): Applicant => ({
  id: `c${++id}`, full_name: `Sample Person${id}`, stage: 'referred', phone: '07700900123', email: null, date_of_birth: '1980-01-01', adults: 1, children: 0, household_type: 'single',
  notes: null, requirements: null, on_uc: true, pip: null, lcwra: true, benefit_cap: 'not_capped', postcode_area: 'HA1', age_band: '35_plus', council: 'Harrow', referring_borough: null, tier: 2, tier_locked: true,
  officer_name: null, officer_email: null, officer_phone: null, nominated_at: null, officer_replied_at: null, next_call_at: null, next_step: null, iced_at: null, iced_until: null, budget_pcm: null, housing_situation: null, urgency: null,
  last_contact_at: at(40), last_inbound_at: null, last_outreach_at: null, outreach_status: null, created_at: at(60), updated_at: at(40), stage_changed_at: null, ...x,
}) as unknown as Applicant;
const line = (a: Applicant, channel: Parameters<typeof noteActivity>[0], text: string, when: string): Line => ({ entity_type: 'applicant', entity_id: a.id, created_at: when, actor: null, ...noteActivity(channel, text) }) as Line;
const none: Stock = { homes: [], inTheWay: 'over their LHA' };
const flat = (n: number) => ({ id: `p${n}`, address_line: `Flat ${n}, 1 Sample Road, Harrow HA1 2AA`, postcode: 'HA1 2AA', property_type: '1 bed', bedrooms: 1, rent_pcm: 1200, rent_text: null, notes: null, area: null, borough: 'Harrow', furnished: null, lha_area: null }) as unknown as RuleProperty;
const two: Stock = { homes: [flat(1), flat(2)], inTheWay: null };
const run = (a: Applicant, lines: Line[] = [], stock = none, deals: Deal[] = [], when = now) => warmUp(a, { deals, lines, stock, now: when });
const step = (w: ReturnType<typeof run>, key: string) => w.steps.find((s) => s.key === key);

// ── tries are written and read back ──
const a = client();
const t1 = line(a, 'whatsapp', tryNote(1, 2, 'asked if they still need a home'), at(6)), t2 = line(a, 'email', tryNote(2, 2, 'told them about 2 homes'), at(4));
check('a try is an ordinary contact with a set opening', t1.kind === 'contact' && t1.body === 'WhatsApp: Warm-up 1 of 2: asked if they still need a home', t1);
const back = readTry(t2);
check('and reads back', back?.n === 2 && back.of === 2 && back.what === 'told them about 2 homes' && back.channel === 'email', back);
check('other lines are not tries', readTry(line(a, 'whatsapp', 'Spoke about a warm-up', at(3))) === null && readTry({ ...t1, kind: 'note' }) === null);
check('oldest first, by client', triesOf([t2, t1]).get(a.id)!.map((t) => t.n).join() === '1,2');
check('a try is not a real contact', realContacts([t1, t2]).size === 0 && realContacts([t1, line(a, 'call', 'Spoke today', at(1))]).get(a.id)?.text === 'Spoke today');
check('more tries than asked for still read sensibly', tryNote(3, 2, 'x') === 'Warm-up 3 of 3: x');

// ── where they stand ──
const never = client({ last_contact_at: null, last_inbound_at: at(34) });
const w0 = run(never);
check('nothing from us logged: never answered, whatever else', w0.standing === 'never' && w0.draft === 'never' && w0.quiet.words === 'No reply from us logged, 34 days', [w0.standing, w0.quiet.words]);
check('even with a home that fits', run(never, [], two).standing === 'never');
check('never OK to close', !closeCheck(w0, 'Stopped replying').ok && closeCheck(w0, null).left[0] === 'answer them', closeCheck(w0, null));
check('a home that fits: worth warming, and says so', run(client(), [], two).standing === 'worth' && run(client(), [], two).why === '2 homes fit now', run(client(), [], two).why);
const theirs = client({ officer_name: 'First Last', officer_email: 'first.last@example.gov.uk', nominated_at: at(50), officer_replied_at: at(49) });
check('an officer sent them: worth warming', run(theirs).standing === 'worth' && run(theirs).why === 'A housing officer sent them', run(theirs).why);
check('neither: one more try', run(client()).standing === 'more');

// ── tried enough: two different days, then three for them to answer ──
check('no tries yet', step(run(a), 'tries')!.state === 'todo' && run(a).next.n === 1 && run(a).left.includes('2 more tries'), step(run(a), 'tries'));
check('one try: one more, and its day is shown', step(run(a, [t1]), 'tries')!.words === 'Tried Thu 10 Dec, 1 of 2' && run(a, [t1]).next.n === 2 && run(a, [t1]).standing === 'more', step(run(a, [t1]), 'tries'));
const twice = line(a, 'call', tryNote(1, 2, 'asked if they still need a home'), at(6, 15));
check('two on one day are one try', step(run(a, [t1, twice]), 'tries')!.words === 'Tried Thu 10 Dec, 1 of 2' && nextTry(triesOf([t1, twice]).get(a.id)!, '2026-12-10') === 1);
const done = run(a, [t1, t2]);
check('two days, and time to answer: OK to close', done.standing === 'close' && done.left.length === 0 && step(done, 'tries')!.words === 'Tried Thu 10 Dec and Sat 12 Dec. No answer.', [done.standing, done.left, step(done, 'tries')]);
const early = run(a, [t1, t2], none, [], new Date(2026, 11, 14, 11));
check('two days after the second is too soon', early.standing === 'more' && step(early, 'tries')!.state === 'wait' && early.answerBy === '2026-12-15' && early.left[0] === 'give them until Tue 15 Dec to answer', early.left);
check('on the third day it is not', run(a, [t1, t2], none, [], new Date(2026, 11, 15, 9)).standing === 'close');
check('a client never answered is heard from after a warm-up', run(never, [line(never, 'whatsapp', tryNote(1, 2, 'answered them'), at(1))]).standing === 'more');
setActiveSettings({ ...DEFAULT_SETTINGS, warmUp: { tries: 1, waitDays: 0 } });
check('the tries and the wait are settings', run(a, [t1]).standing === 'close');
setActiveSettings(DEFAULT_SETTINGS);
const older = client({ last_inbound_at: at(33) });
check('tries from before they last wrote do not count now', run(older, [line(older, 'whatsapp', tryNote(1, 2, 'x'), at(50)), line(older, 'whatsapp', tryNote(2, 2, 'x'), at(47))]).next.n === 1);
const place = (x: Partial<Applicant>, when = now) => placeOf({ ...a, last_contact_at: at(4), ...x }, [], { now: when, tries: triesOf([t1, t2]), contactAt: () => null });
check('they stay cooled off through the tries, and leave when they reply or a step is booked', place({ last_contact_at: at(4), created_at: at(60) })!.bucket === 'cooled' && place({ last_inbound_at: at(0, 9) })!.bucket !== 'cooled' && place({ next_call_at: '2026-12-20' })!.bucket !== 'cooled');

// ── the other steps ──
check('no phone and no email: find a way', step(run(client({ phone: null })), 'reach')!.state === 'todo' && run(client({ phone: null })).left[0] === 'find a way to reach them');
check('not on WhatsApp with no email', step(run(client({ outreach_status: 'not_on_whatsapp' })), 'reach')!.state === 'todo');
check('not on WhatsApp, but an email is fine', step(run(client({ outreach_status: 'not_on_whatsapp', email: 'sample@example.com' })), 'reach')!.state === 'done');
const gaps = client({ on_uc: null, benefit_cap: null });
check('missing answers are to ask for', step(run(gaps), 'missing')!.state === 'todo' && run(gaps).left.includes('ask for what is missing') && run(gaps).draft === 'details');
check('asked and not answered: our part is done', step(run(gaps, [line(gaps, 'whatsapp', askedNote(warmQuestions(gaps)), at(3))]), 'missing')!.state === 'wait');
check('asked in a warm-up counts too', step(run(gaps, [line(gaps, 'whatsapp', tryNote(1, 2, tryWhat('details', gaps)), at(3))]), 'missing')!.words === 'Asked on 13 Dec 2026, no answer yet', step(run(gaps, [line(gaps, 'whatsapp', tryNote(1, 2, tryWhat('details', gaps)), at(3))]), 'missing'));
check('nothing fits: the one thing in the way', step(run(client()), 'homes')!.words === 'Nothing in stock fits: over their LHA' && step(run(client()), 'homes')!.state === 'done');
const b = client();
const sent = (n: number): Deal => ({ id: `d${n}`, applicant_id: b.id, property_id: `p${n}`, address: '', status: 'sent', created_at: at(40), updated_at: at(40) }) as unknown as Deal;
check('homes that fit are to tell them about', run(b, [], two).left.includes('tell them about the homes that fit') && run(b, [], two).draft === 'home');
check('all sent already: nothing left to tell them', step(run(b, [], two, [sent(1), sent(2)]), 'homes')!.state === 'done' && run(b, [], two, [sent(1), sent(2)]).draft === 'check');
check('no officer: no officer step', !step(run(b), 'officer'));
const officerDone = [line(theirs, 'whatsapp', tryNote(1, 2, 'x'), at(8)), line(theirs, 'whatsapp', tryNote(2, 2, 'x'), at(6))];
check('an officer has to be told first', run(theirs, officerDone).left.join() === 'tell their officer' && run(theirs, officerDone).standing === 'worth', run(theirs, officerDone).left);
check('told: OK to close', run(theirs, [...officerDone, line(theirs, 'note', officerTold(), at(2))]).standing === 'close', run(theirs, [...officerDone, line(theirs, 'note', officerTold(), at(2))]));

// ── drafts ──
const all = { ...DEFAULT_SETTINGS.warmUpMessages };
check('no em dashes in the standard words', Object.values(all).every((t) => !/\u2014/.test(t)));
const homes = { n: 2, text: propertiesText([flat(1), flat(2)] as never) };
const text = (kind: Parameters<typeof warmUpText>[0], who = client(), x = {}) => warmUpText(kind, who, { myName: '[Your name]', homes, ...x });
check('each case has its own message, filled in', (['never', 'home', 'check'] as const).every((k) => /^Hi Sample, this is \[Your name\] from Keel Lettings\./.test(text(k)) && !/[{}]/.test(text(k)) && text(k).endsWith('[Your name], Keel Lettings')), text('home'));
check('the homes are in it', text('home').includes('2 homes') && text('home').includes('Sample Road') && text('home', client(), { homes: { n: 1, text: 'One' } }).includes('a home that'));
check('with no home it never says there is one', [null, { n: 0, text: '' }].every((h) => !/home(s)? that could suit|homes? that fits?/.test(text('home', client(), { homes: h })) && text('home', client(), { homes: h }) === text('check')), text('home', client(), { homes: null }));
check('details asks what is missing', text('details', gaps).includes('Universal Credit') && !/[{}]/.test(text('details', gaps)), text('details', gaps));
check('with nothing to ask it is the check message', text('details') === text('check'));
check('no name saved: it still reads right', warmUpText('check', client(), { myName: null }).startsWith('Hi Sample, this is Keel Lettings.') && warmUpText('check', client(), { myName: null }).endsWith('Keel Lettings'), warmUpText('check', client(), { myName: null }));
check('the words are the team\'s', text('check', client(), { template: 'Hello {First_Name}' }) === 'Hello Sample');
check('a name with a dollar sign is left alone', text('check', client({ full_name: '$& Person' })).startsWith('Hi $&,'));
// what must never be in a message
const hard = client({ notes: 'Fled domestic abuse, police involved, PTSD, care leaver, MAPPA', requirements: 'Refuge until June', housing_situation: 'refuge', sar_exempt: true, sar_exempt_reason: 'domestic_abuse', pip: null, lcwra: null, on_uc: null } as Partial<Applicant>);
const everything = (['never', 'home', 'details', 'check'] as const).map((k) => text(k, hard)).join('\n') + officerQuietEmail(hard, [], null).body + tryWhat('details', hard) + JSON.stringify(run(hard, [], two).steps.filter((s) => s.key !== 'missing')) + run(hard).why;
check('nothing about abuse, police, health or why they are exempt', !/abuse|police|ptsd|care leaver|mappa|refuge|exempt|health|PIP|LCWRA|disab/i.test(everything), everything.match(/abuse|police|ptsd|care leaver|mappa|refuge|exempt|health|PIP|LCWRA|disab/i));
check('the health question is left to Ask them', warmQuestions(hard).every((q) => q.key !== 'health') && warmQuestions(hard).length > 0);
check('only health missing: there is no details draft', !run(client({ pip: null, lcwra: null })).drafts.includes('details') && run(client({ pip: null, lcwra: null })).draft === 'check', run(client({ pip: null, lcwra: null })).drafts);
const mail = officerQuietEmail(theirs, triesOf(officerDone).get(theirs.id)!, '[Your name]');
check('the officer email has a first name only', mail.body.startsWith('Hi First,') && mail.body.includes('Tue 8 Dec and Thu 10 Dec') && !mail.body.includes(theirs.full_name) && !mail.subject.includes(theirs.full_name), mail.body);

// ── closing ──
const mid = run(a, [t1]);
check('what is left shows until the steps are done', !closeCheck(mid, 'Stopped replying').ok && closeCheck(mid, 'Stopped replying').left.join() === '1 more try', closeCheck(mid, 'Stopped replying'));
check('they told us, or there is nobody to warm: no steps', ['Found somewhere else', 'The council placed them', 'A duplicate of another client', 'Changed their mind'].every((r) => closeCheck(w0, r).ok));
check('those reasons are all in the closing list', [...NO_STEPS].every((r) => [...CLOSE_REASONS.rejected, ...CLOSE_REASONS.lost].includes(r as never)), [...NO_STEPS]);
check('closed anyway: the timeline says so', closedEarly(mid.left) === 'Closed without a full warm-up. Still to do: 1 more try');
check('homeless tonight and temporary accommodation are asked again', sureAbout(client({ urgency: 'homeless_tonight' } as Partial<Applicant>)) === 'homeless tonight' && sureAbout(client({ housing_situation: 'Temporary accommodation', requirements: 'Only Harrow' })) === 'in temporary accommodation' && sureAbout(client({ urgency: 'temp_accommodation' } as Partial<Applicant>)) === 'in temporary accommodation' && sureAbout(client()) === null,
  [sureAbout(client({ urgency: 'homeless_tonight' } as Partial<Applicant>)), sureAbout(client({ housing_situation: 'Temporary accommodation' }))]);

// ── the homes come from the matching rules ──
const rent = Math.floor(rateFor('North West London', 1)! - 40);
const real = { ...flat(9), rent_pcm: rent, accommodation_type: 'self_contained', suitable_for: [] } as RuleProperty;
check('a home that fits is found', stockFor(client(), [real]).homes.length === 1 && stockFor(client(), [real]).inTheWay === null, stockFor(client(), [real]));
const dear = stockFor(client(), [{ ...real, id: 'p8', rent_pcm: rent + 900 } as RuleProperty]);
check('none that fit: what is in the way', dear.homes.length === 0 && dear.inTheWay === 'over their LHA', dear);
check('no homes at all', stockFor(client(), []).inTheWay === null);
const unsized = stockFor(client(), [{ ...real, id: 'p7', bedrooms: null, property_type: null, notes: null } as RuleProperty]);
check('a home nobody has recorded the size of is never offered', unsized.homes.length === 0, unsized);
check('one marked not ready is never offered', stockFor(client(), [{ ...real, not_ready_at: at(1) } as RuleProperty]).homes.length === 0);

// ── homes sent in a warm-up are part of the try, not a conversation ──
const wa = (d: number): Line => ({ ...line(a, 'whatsapp', '', at(d)), kind: 'whatsapp', body: 'Sent Sample Road on WhatsApp' });
const tryAt = line(a, 'whatsapp', tryNote(1, 2, 'told them about 1 home'), at(2));
const spokeAt = line(a, 'whatsapp', 'Said hello', at(50));
check('its WhatsApp line does not start the quiet count again', realContacts([tryAt, wa(2), spokeAt]).get(a.id)?.at === spokeAt.created_at, realContacts([tryAt, wa(2), spokeAt]).get(a.id));
check('homes sent another day still do', realContacts([tryAt, wa(9), spokeAt]).get(a.id)?.at === wa(9).created_at);

console.log(failed ? `\n${failed} FAILED` : '\nAll warm-up checks pass');
process.exit(failed ? 1 : 0);
