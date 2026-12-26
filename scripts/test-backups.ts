// Checks for the back-ups: every rule can be let go, each home says what is in the way, and none of it changes what
// fits, what is recommended or what is counted. Also studios beside 1 beds, and homes added but not sent yet.
// Run with: npx tsx scripts/test-backups.ts
import { backupsForApplicant, backupsForProperty, bestForClient, letGo, matchesForApplicant, matchesForProperty, RULE_LABEL, ruledMatch } from '../src/lib/matchRules';
import type { Hidden, RuleProperty } from '../src/lib/matchRules';
import { clientNeeds, scoreAnyway } from '../src/lib/propertyMatch';
import { rateFor } from '../src/lib/lha';
import { DEFAULT_SETTINGS, setActiveSettings } from '../src/lib/settings';
import { DEAL_LABEL, isGoing, isLive, nextMove, wasSent } from '../src/lib/progress';
import { furthest } from '../src/lib/funnel';
import { triageOf } from '../src/lib/triage';
import type { Applicant, Deal } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail && !ok ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};
setActiveSettings(DEFAULT_SETTINGS);
const today = '2026-12-26';
const o = { today };
let id = 0;
const client = (p: Partial<Applicant> = {}): Applicant => ({
  id: `a${++id}`, full_name: 'Test Client', phone: null, email: null, date_of_birth: null, adults: 1, children: 0,
  benefit_type: null, referring_borough: null, source: 'website', referred_by: null, stage: 'referred',
  budget_pcm: null, lha_band: null, requirements: null, notes: null, on_uc: true, pip: false, lcwra: false,
  council_registered: true, work_status: 'not_working', household_type: 'single', urgency: null, council: 'Lewisham',
  officer_name: null, officer_email: null, officer_phone: null, housing_situation: null, consent: true,
  tier: null, created_at: '2026-12-20', updated_at: '2026-12-20', postcode_area: null, age_band: '35_plus', benefit_cap: 'not_capped',
  bedrooms_needed: 1, max_top_up: null, ...p,
});
let pid = 0;
const property = (p: Partial<RuleProperty> = {}): RuleProperty & { id: string } => ({
  id: `p${++pid}`, address_line: `Flat ${pid}, ${pid} Test Road, London SE26 5AA`, postcode: 'SE26 5AA', area: null, borough: 'Lewisham', property_type: '1-Bed Flat', bedrooms: 1,
  rent_pcm: 1000, rent_text: null, furnished: null, notes: null, lha_area: null, accommodation_type: 'self_contained', suitable_for: [], floor: null, lift: null, ...p,
} as RuleProperty & { id: string });
const isel1 = rateFor('Inner South East London', 1)!;

// ── studios beside 1 beds, for anyone on the 1 bed rate ──
const single = client();
const oneBed = property({ rent_pcm: 1200 }), studio = property({ property_type: 'Studio', bedrooms: 0, rent_pcm: 950 }), unknown = property({ property_type: null, bedrooms: null, rent_pcm: 900 });
const list = matchesForApplicant(single, [studio, unknown, oneBed], o);
check('a 1 bed, then the studio, then the one with no size recorded', list.map((x) => x.property.id).join() === [oneBed.id, studio.id, unknown.id].join(), list.map((x) => `${x.property.property_type} ${x.match.strength}`).join());
const local = client({ notes: 'Looking in Lewisham', postcode_area: 'SE26' });
check('a studio is Good, not Strong, beside a Strong 1 bed', ruledMatch(studio, local, o).match?.strength === 'good' && ruledMatch(oneBed, local, o).match?.strength === 'strong', `${ruledMatch(studio, local, o).match?.score} ${ruledMatch(oneBed, local, o).match?.score}`);
check('and it is recommended with it', bestForClient(single, list).some((x) => x.property.id === studio.id));
const shared1 = property({ property_type: 'En-suite Studio', bedrooms: 0, accommodation_type: 'shared_kitchen', rent_pcm: 900 });
const ord = matchesForApplicant(single, [unknown, shared1, studio, oneBed], o);
check('an en-suite studio comes after a studio of their own, only Possible, and says to ask', ord.map((x) => x.property.id).join() === [oneBed.id, studio.id, shared1.id, unknown.id].join() && ord[2].match.strength === 'possible' && ord[2].match.cautions.some((c) => /^En-suite studio, they asked for a 1 bed/.test(c)), ord.map((x) => `${x.property.property_type} ${x.match.strength}`).join());
check('someone who asked for a studio still gets an en-suite one as a fit', ruledMatch(shared1, client({ bedrooms_needed: 0, notes: 'Lewisham' }), o).match?.strength !== 'possible');
const young = client({ age_band: 'under_35' });
check('on the shared rate, a studio at the 1 bed rate is over their LHA, as a 1 bed is', ruledMatch(studio, young, o).hidden === 'over_lha' && ruledMatch(oneBed, young, o).hidden === 'over_lha');
check('under 35 on PIP is paid the 1 bed rate: both', !!ruledMatch(studio, client({ age_band: 'under_35', pip: true }), o).match);
const dearStudio = property({ property_type: 'Studio', bedrooms: 0, rent_pcm: Math.round(isel1 + 100) });
check('a studio over the 1 bed LHA is still held back, as over their LHA', !ruledMatch(dearStudio, single, o).match && !!backupsForApplicant(single, [dearStudio], o)[0]?.match.stops.some((s) => s.rule === 'over_lha'));
for (const words of ['No studios please, a 1 bed', "I don't want a studio", 'Not a room or studio', 'At least a 1 bed', 'Needs a one bed minimum', "Can't live in a studio", 'A 1 bed flat only']) {
  check(`"${words}": no studios`, clientNeeds(client({ notes: words })).noStudio && ruledMatch(studio, client({ notes: words }), o).hidden === 'wants_1bed');
}
for (const words of ['Looking for a 1 bed', 'Studio or 1 bed', 'No pets. Studio is fine', 'I have no money, need a studio', 'Not fussy, any studio']) {
  check(`"${words}": studios are fine`, !clientNeeds(client({ notes: words })).noStudio, JSON.stringify(clientNeeds(client({ notes: words })).noStudio));
}
check('someone who wants 2 bedrooms is not offered a studio', ruledMatch(studio, client({ bedrooms_needed: 2 }), o).hidden === 'wants_1bed');
const couple = client({ household_type: 'couple', adults: 2 });
check('two adults: still no studio as standard', ruledMatch(studio, couple, o).hidden === 'one_room');
const own = client({ requirements: 'Self-contained only' });
const ensuite = property({ property_type: 'En-suite Studio', bedrooms: 0, accommodation_type: 'shared_kitchen', rent_pcm: 900 });
check('self-contained only: a shared kitchen is held back', !matchesForApplicant(own, [ensuite], o).length);

// ── one of the best few is always a home their LHA covers, when there is one ──
const pip = client({ pip: true, budget_pcm: 1800, notes: 'Lewisham', postcode_area: 'SE26' });
const dear = [1500, 1510, 1520].map((rent_pcm) => property({ rent_pcm }));
const few = bestForClient(pip, matchesForApplicant(pip, [...dear, studio], o));
check('three 1 beds over their LHA and a studio within it: two of them, then the studio', few.length === 3 && few[2].property.id === studio.id && few.slice(0, 2).every((x) => x.property.property_type === '1-Bed Flat'), few.map((x) => `${x.property.property_type} ${x.property.rent_pcm}`).join());
check('nothing within their LHA: the best three stand', bestForClient(pip, matchesForApplicant(pip, dear, o)).length === 3);
const withCheap = bestForClient(pip, matchesForApplicant(pip, [...dear, oneBed, studio], o));
check('a 1 bed within their LHA already there: no change', withCheap.some((x) => x.property.id === oneBed.id) && withCheap.every((x) => x.property.id !== studio.id), withCheap.map((x) => `${x.property.property_type} ${x.property.rent_pcm}`).join());
check('one marked not ready is never the one', !bestForClient(pip, matchesForApplicant(pip, [...dear, { ...studio, not_ready_at: '2026-12-20' } as typeof studio], o)).some((x) => x.property.id === studio.id));

// ── every rule can be let go ──
const back = (a: Applicant, p: RuleProperty & { id: string }) => backupsForApplicant(a, [p], o)[0]?.match.stops.map((s) => s.rule) ?? null;
const over = property({ rent_pcm: Math.round(isel1 + 300) });
const cases: Array<[string, Applicant, RuleProperty & { id: string }, Hidden]> = [
  ['over their LHA, on UC alone', single, over, 'over_lha'],
  ['a studio for two adults', couple, studio, 'one_room'],
  ['a shared kitchen for someone who wants their own', own, ensuite, 'shared'],
  ['another area', client({ notes: 'Harrow only please', council: null }), property({ rent_pcm: 1000 }), 'area'],
  ['upstairs with no lift', client({ notes: 'Needs ground floor, cannot do stairs' }), property({ floor: 3, lift: false } as Partial<RuleProperty>), 'stairs'],
  ['a 3 bed for a single person', single, property({ property_type: '3-Bed House', bedrooms: 3, rent_pcm: 1100 }), 'too_big'],
  ['a studio for a family', client({ household_type: 'family', children: 2, bedrooms_needed: 2 }), studio, 'size'],
  ['a 2 bed, household not recorded', client({ household_type: null, bedrooms_needed: 2 }), property({ property_type: '2-Bed Flat', bedrooms: 2, rent_pcm: 1100 }), 'household'],
  ['women only', client({ female_only: true } as Partial<Applicant>), property(), 'female_only'],
  ['marked for other clients', client({ household_type: 'single' }), property({ suitable_for: ['families'] } as Partial<RuleProperty>), 'suits'],
];
for (const [what, a, p, rule] of cases) {
  const stops = back(a, p);
  check(`${what}: held back, and a back-up that says so`, !matchesForApplicant(a, [p], o).length && !!stops?.includes(rule), JSON.stringify(stops));
}
const officer = client({ officer_name: 'First Last', officer_email: 'first.last@lewisham.gov.uk' });
const watford = property({ address_line: '1 Test Road, Watford WD24 5EW', postcode: 'WD24 5EW', borough: 'Watford', rent_pcm: 900 });
check('outside London for a London officer\'s client', !!back(officer, watford)?.includes('outside_london'), JSON.stringify(back(officer, watford)));
check('a place in a building they turned down', !!backupsForApplicant(single, [property({ address_line: 'Flat 2, 9 Test Road, London SE26 5AA' })], { ...o, deals: [{ applicant_id: single.id, address: 'Flat 1, 9 Test Road, London SE26 5AA', status: 'fell_through', fell_through_reason: 'Client said no' }] as never })[0]?.match.stops.some((s) => s.rule === 'turned_down'));

// ── everything held back is there, whatever the reason ──
const stock = [oneBed, studio, unknown, over, ensuite, watford, property({ property_type: '4-Bed House', bedrooms: 4, rent_pcm: 2600 }), property({ property_type: 'HMO Room', bedrooms: 0, accommodation_type: 'hmo_room', rent_pcm: 700 }), property({ rent_pcm: null })];
for (const a of [single, couple, own, young, officer, client({ household_type: 'family', children: 3 }), client({ notes: 'Harrow only', council: null })]) {
  const fits = matchesForApplicant(a, stock, o), rest = backupsForApplicant(a, stock, o);
  check(`fits (${fits.length}) and back-ups (${rest.length}) are all ${stock.length} homes, each one once, each back-up with a reason`, fits.length + rest.length === stock.length && new Set([...fits, ...rest].map((x) => x.property.id)).size === stock.length && rest.every((x) => x.match.stops.length > 0 && x.match.stops.every((s) => s.why && RULE_LABEL[s.rule])),
    JSON.stringify(rest.filter((x) => !x.match.stops.length).map((x) => x.property)));
  check('  the fewest things in the way first', rest.every((x, i) => !i || rest[i - 1].match.stops.length <= x.match.stops.length));
  check('  and what fits says nothing is in the way', fits.every((x) => x.match.stops.length === 0));
}
check('no back-ups for someone on ice or lost', !backupsForApplicant(client({ iced_at: '2026-12-20', iced_until: null } as Partial<Applicant>), stock, o).length && !backupsForApplicant(client({ stage: 'lost' }), stock, o).length && scoreAnyway(oneBed, client({ stage: 'fee_paid' })) === null);
const people = [single, couple, own, young, officer];
check('the same from the home\'s side', matchesForProperty(over, people, o).length + backupsForProperty(over, people, o).length === people.length);
const asked = JSON.stringify(matchesForApplicant(couple, stock, o).map((x) => x.property.id));
backupsForApplicant(couple, stock, o);
check('looking at back-ups changes nothing about what fits', JSON.stringify(matchesForApplicant(couple, stock, o).map((x) => x.property.id)) === asked);

// ── letting rules go, one at a time ──
const held = (rules: Hidden[]) => rules.map((rule) => ({ rule, why: rule }));
const items = [held(['over_lha']), held(['over_lha']), held(['area']), held(['over_lha', 'area']), held(['stairs', 'area'])];
const none = letGo(items, (x) => x, new Set());
check('nothing let go: nothing shown, and each rule says how many it would bring in', !none.shown.length && !none.still && JSON.stringify(none.rules) === JSON.stringify([{ rule: 'over_lha', n: 3, adds: 2 }, { rule: 'area', n: 3, adds: 1 }, { rule: 'stairs', n: 1, adds: 0 }]), JSON.stringify(none));
const one = letGo(items, (x) => x, new Set<Hidden>(['over_lha']));
check('over their LHA let go: two shown, one more has something else in the way', one.shown.length === 2 && one.still === 1 && one.rules[0].rule === 'over_lha' && one.rules.find((r) => r.rule === 'area')?.adds === 2, JSON.stringify(one));
check('all let go: all shown', letGo(items, (x) => x, new Set<Hidden>(['over_lha', 'area', 'stairs'])).shown.length === items.length);

// ── added, not sent yet ──
const deal = (status: Deal['status'], p: Partial<Deal> = {}) => ({ id: 'd1', applicant_id: single.id, property_id: oneBed.id, address: oneBed.address_line, status, viewing_at: null, created_at: '2026-12-26T09:00:00Z', updated_at: '2026-12-26T09:00:00Z', ...p } as Deal);
check('it says so, and the next thing is to send it', DEAL_LABEL.added === 'Not sent yet' && nextMove('added')?.to === 'sent');
check('it is being lined up for them, but they have not seen it', isLive(deal('added')) && !wasSent(deal('added')) && !isGoing(deal('added')) && wasSent(deal('sent')) && isGoing(deal('viewing')) && !isGoing(deal('sent')));
check('the funnel does not count it as sent a home', furthest(single, [deal('added')]) < furthest(single, [deal('sent')]));
const now = new Date('2026-12-26T12:00:00Z');
const t = triageOf(single, { properties: [oneBed], deals: [deal('added')], now }), sent = triageOf(single, { properties: [oneBed], deals: [deal('sent')], now });
check('triage: sending is the thing to do now, with the home named', t.stations.find((s) => s.key === 'sent')?.state === 'now' && t.actions.some((x) => x.kind === 'send' && /^Send Test Flat/.test(x.words)), JSON.stringify(t.actions));
check('triage: once sent, that is done', sent.stations.find((s) => s.key === 'sent')?.state === 'done' && !sent.actions.some((x) => /not sent yet/.test(x.why ?? '')));

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nAll back-up checks pass');
