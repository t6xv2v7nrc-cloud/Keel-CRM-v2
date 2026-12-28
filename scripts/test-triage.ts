// Checks for triage: priority, the stations, the next action, the drafted reply and the machine's totals.
// Run with: npx tsx scripts/test-triage.ts
import { byUrgency, draftReply, machineOf, triageOf, whoWords } from '../src/lib/triage';
import { DEFAULT_SETTINGS, setActiveSettings } from '../src/lib/settings';
import { rateFor } from '../src/lib/lha';
import type { RuleProperty } from '../src/lib/matchRules';
import type { Applicant, Deal } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};
setActiveSettings({ ...DEFAULT_SETTINGS, showPossibleMatches: true });

// local times: 14 December 2026 is a Monday
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m);
const iso = (day: number, h: number, m = 0) => at(day, h, m).toISOString();
const now = at(14, 11);

let n = 0;
const client = (p: Partial<Applicant>): Applicant => ({
  id: `a${++n}`, full_name: 'Amira Hassan', phone: null, email: null, date_of_birth: '1980-01-01', adults: 1, children: 0, benefit_type: null, referring_borough: null,
  source: null, referred_by: null, stage: 'referred', budget_pcm: 1200, lha_band: null, requirements: null, notes: 'I want a 1 bed in Harrow', on_uc: true, pip: null,
  lcwra: true, council_registered: null, work_status: null, household_type: 'single', urgency: null, council: 'Harrow', officer_name: null,
  officer_email: null, officer_phone: null, housing_situation: null, consent: null, tier: null, created_at: iso(14, 9), updated_at: iso(14, 9),
  stage_changed_at: iso(14, 9), iced_at: null, iced_until: null, iced_reason: null, nominated_at: null, officer_replied_at: null,
  postcode_area: 'HA1', age_band: '35_plus', benefit_cap: 'not_capped', last_outreach_at: null, outreach_status: null, last_inbound_at: null, ...p,
} as Applicant);
let pid = 0;
const property = (p: Partial<RuleProperty>): RuleProperty => ({
  id: `p${++pid}`, address_line: `Flat ${pid}, 1 Test Road, Harrow HA1 2AA`, postcode: 'HA1 2AA', area: null, borough: 'Harrow', property_type: '1 bed', bedrooms: 1,
  rent_pcm: 1000, rent_text: null, furnished: null, notes: null, lha_area: null, accommodation_type: 'self_contained', suitable_for: [], ...p,
});
const deal = (a: Applicant, p: Partial<Deal>): Deal => ({ id: `d${++pid}`, applicant_id: a.id, property_id: 'p1', address: 'Flat 1, 1 Test Road, Harrow HA1 2AA', status: 'viewing',
  viewing_at: null, move_in_on: null, fell_through_reason: null, notes: null, created_at: iso(10, 11), updated_at: iso(10, 11),
  viewing_outcome: null, reason_lost: null, outcome_at: null, outcome_sent_to_officer_at: null, ...p } as Deal);

const rate = rateFor('North West London', 1)!;
const stock = [property({ rent_pcm: Math.floor(rate - 30) }), property({ rent_pcm: Math.floor(rate - 60) })];

// ── an officer referral that just arrived, with homes that fit ──
const officerClient = client({ officer_name: 'Jo Brennan', officer_email: 'jo.brennan@harrow.gov.uk', nominated_at: iso(14, 10) });
const t1 = triageOf(officerClient, { properties: stock, deals: [], now });
check('an officer referral that fits stock is hot or warm', t1.priority === 'hot' || t1.priority === 'warm', `${t1.priority} ${t1.score}`);
check('the next thing is the first reply to the officer', t1.next?.kind === 'reply' && /Reply to Jo about Amira/.test(t1.next.words), t1.next?.words);
check('the reply is due by 2pm today and not late yet', !!t1.next && !t1.next.late && /2pm today/.test(t1.next.why), t1.next?.why);
check('the replied station is now, matched is done, sent is now', t1.stations.find((s) => s.key === 'replied')?.state === 'now'
  && t1.stations.find((s) => s.key === 'matched')?.state === 'done' && t1.stations.find((s) => s.key === 'sent')?.state === 'now');
check('after the reply, send the best matches comes next', t1.actions[1]?.kind === 'send', t1.actions.map((a) => a.kind).join(','));
check('it found both homes as fits', t1.matches.total === 2 && t1.matches.best.length >= 1, JSON.stringify(t1.matches));
check('the verdict says who, the route and what fits', /^Single, 35 plus, on UC and LCWRA\. Officer referral from Harrow\. \d (strong|good) fits? in stock\.$/.test(t1.verdict), t1.verdict);
check('the reply is drafted to the officer with the client first name only', !!t1.reply && t1.reply.to === 'jo.brennan@harrow.gov.uk'
  && /^Hi Jo,/.test(t1.reply.body) && /referring Amira\./.test(t1.reply.body) && !/Hassan/.test(t1.reply.body) && /within their LHA/.test(t1.reply.body), t1.reply?.body);
check('no em dashes in the drafted reply', !/—/.test(t1.reply?.body ?? ''));

// ── late: past the reply target makes it hot ──
const late = triageOf(officerClient, { properties: stock, deals: [], now: at(14, 16) });
check('a late first reply makes it hot and says it was due', late.priority === 'hot' && late.late && /was due/.test(late.next?.why ?? ''), `${late.priority} ${late.next?.why}`);
check('the replied station shows late', late.stations.find((s) => s.key === 'replied')?.state === 'late');

// ── replied, nothing fits, missing answers ──
const thin = client({ officer_name: 'Jo Brennan', nominated_at: iso(14, 9), officer_replied_at: iso(14, 9, 30), age_band: null, date_of_birth: null, notes: 'Needs a place in Harrow' });
const t2 = triageOf(thin, { properties: [], deals: [], now });
check('nothing in stock: find them a home is an action, the matched station is now', t2.actions.some((a) => a.kind === 'source') && t2.stations.find((s) => s.key === 'matched')?.state === 'now',
  t2.actions.map((a) => a.kind).join(','));
check('missing the age band: ask for it', t2.gaps.includes('Age band') && t2.actions.some((a) => a.kind === 'ask' && /age band/.test(a.words)), t2.gaps.join(','));
check('the replied station is done', t2.stations.find((s) => s.key === 'replied')?.state === 'done');
check('nothing fits takes points off', t2.factors.some((f) => f.points < 0 && /Nothing in stock/.test(f.words)));
const draft = draftReply(thin, t2.matches, t2.gaps, 'Ridwan');
check('with nothing in stock, the reply says so and asks for what is missing', /Nothing in our current stock fits Amira yet/.test(draft.body) && /could you confirm: age band/.test(draft.body), draft.body);

// ── a viewing passed with nothing recorded ──
const viewer = client({ stage: 'viewing', officer_name: 'Jo Brennan', nominated_at: iso(1, 9), officer_replied_at: iso(1, 10) });
const passed = deal(viewer, { status: 'viewing', viewing_at: iso(14, 8) });
const t3 = triageOf(viewer, { properties: stock, deals: [passed], now });
check('a viewing that has passed is to be recorded, first, and late after 2 hours', t3.next?.kind === 'record' && t3.next.late, `${t3.next?.kind} ${t3.next?.late}`);
check('the viewing station is late', t3.stations.find((s) => s.key === 'viewing')?.state === 'late');
const askedAt = (days: number) => new Map([[thin.id, { at: new Date(now.getTime() - days * 86_400_000).toISOString(), channel: 'whatsapp' as const, text: 'Asked for: age', actor: null }]]);
const askOf = (days: number) => triageOf(thin, { properties: [], deals: [], now, contacts: askedAt(days) }).actions.find((a) => a.kind === 'ask')!;
check('asked today: wait for the answer, not ask again', /^Wait for .* answers$/.test(askOf(0.2).words) && /in the last day/.test(askOf(0.2).why), askOf(0.2).words);
check('asked three days ago with no answer: ask again', / again: /.test(askOf(3).words) && askOf(3).why === 'Asked 3 days ago, no answer yet', `${askOf(3).words} (${askOf(3).why})`);
check('with a live deal it does not ask to send more', !t3.actions.some((a) => a.kind === 'send'));

// ── an upcoming viewing and an accepted offer ──
const soon = triageOf(viewer, { properties: stock, deals: [deal(viewer, { status: 'viewing', viewing_at: iso(15, 10) })], now });
check('a viewing tomorrow: confirm it', soon.actions.some((a) => a.kind === 'viewing' && /Confirm Amira's viewing/.test(a.words)) && soon.at === 'viewing', `${soon.at}`);
const offered = client({ stage: 'offer' });
const t4 = triageOf(offered, { properties: stock, deals: [deal(offered, { status: 'accepted', viewing_at: iso(5, 10), viewing_outcome: 'offered' })], now });
check('an accepted offer: get them moved in, at the offer station', t4.next?.kind === 'movein' && t4.at === 'offer', `${t4.next?.kind} ${t4.at}`);

// ── parked ──
const iced = client({ iced_at: iso(10, 9), iced_until: '2027-01-10' });
check('on ice is parked with nothing to do', triageOf(iced, { properties: stock, deals: [], now }).priority === 'parked' && !triageOf(iced, { properties: stock, deals: [], now }).next);
const housed = client({ stage: 'placed' });
const t5 = triageOf(housed, { properties: stock, deals: [], now });
check('housed is parked, every station done', t5.priority === 'parked' && t5.stations.every((s) => s.state === 'done' || s.state === 'skip') && /Housed\./.test(t5.verdict), t5.verdict);

// ── urgency and who ──
const tonight = client({ urgency: 'homeless_tonight', created_at: iso(1, 9) });
const tTonight = triageOf(tonight, { properties: stock, deals: [], now });
check('homeless tonight scores higher than the same client otherwise', tTonight.score > triageOf(client({ created_at: iso(1, 9) }), { properties: stock, deals: [], now }).score);
check('who words', whoWords(client({ household_type: 'family', children: 2 })) === 'Family, 2 children' && whoWords(client({ household_type: 'couple' })) === 'Couple');

// ── chasing ──
const quiet = client({ last_outreach_at: iso(8, 10), outreach_status: 'sent', created_at: iso(1, 9) });
check('sent with no reply for days: chase them', triageOf(quiet, { properties: stock, deals: [], now }).actions.some((a) => a.kind === 'chase'));

// ── the machine ──
const people = [officerClient, thin, viewer, offered, iced, housed, client({ stage: 'lost' })];
const m = machineOf(people, { properties: stock, deals: [passed], now });
check('the machine counts only those still being housed, not on ice', m.stations.reduce((s, x) => s + x.count, 0) === 4, JSON.stringify(m.stations));
check('the queue puts late first', m.queue[0]?.triage.late === true, m.queue.map((q) => `${q.applicant.id}:${q.triage.late}`).join(' '));
check('byUrgency: late beats a higher score', byUrgency({ ...t1, late: true, score: 10 }, { ...t1, late: false, score: 99 }) < 0);

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
