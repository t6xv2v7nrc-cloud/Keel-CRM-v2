// Checks for clients who used to see nothing: a floor nobody recorded, a budget over the LHA, places listed in the
// council box, and what comes close when nothing fits. Run with: npx tsx scripts/test-nothing-fits.ts
import { askTheFloor, bestForClient, closeMatches, heldToAreas, lhaFitOf, matchesForApplicant, overTheirLha, ruledMatch, targetsOf } from '../src/lib/matchRules';
import type { RuleProperty } from '../src/lib/matchRules';
import { accessOf, clientNeeds, floorOf } from '../src/lib/propertyMatch';
import { placesInCouncilBox } from '../src/lib/london';
import { rateFor } from '../src/lib/lha';
import { DEFAULT_SETTINGS, setActiveSettings } from '../src/lib/settings';
import { clientMessage } from '../src/lib/whatsapp';
import type { Applicant } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail && !ok ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};
setActiveSettings(DEFAULT_SETTINGS);
const today = '2026-12-25';
let id = 0;
const client = (p: Partial<Applicant>): Applicant => ({
  id: `a${++id}`, full_name: 'Test Client', phone: null, email: null, date_of_birth: null, adults: 1, children: 0,
  benefit_type: null, referring_borough: null, source: 'website', referred_by: null, stage: 'referred',
  budget_pcm: null, lha_band: null, requirements: null, notes: null, on_uc: true, pip: false, lcwra: false,
  council_registered: true, work_status: 'not_working', household_type: 'single', urgency: null, council: null,
  officer_name: null, officer_email: null, officer_phone: null, housing_situation: null, consent: true,
  tier: null, created_at: '2026-12-20', updated_at: '2026-12-20', postcode_area: null, age_band: '35_plus', benefit_cap: 'not_capped',
  bedrooms_needed: 1, max_top_up: null, ...p,
});
let pid = 0;
const property = (p: Partial<RuleProperty>): RuleProperty => ({
  id: `p${++pid}`, address_line: `Flat ${pid}, 1 Test Road, London SE26 5AA`, postcode: 'SE26 5AA', area: null, borough: 'Lewisham', property_type: '1-Bed Flat', bedrooms: 1,
  rent_pcm: 1000, rent_text: null, furnished: null, notes: null, lha_area: null, accommodation_type: 'self_contained', suitable_for: [], floor: null, lift: null, ...p,
});
const isel1 = rateFor('Inner South East London', 1)!;

// ── the case that started it: PIP, a 1 bed, stairs are hard, a budget, in temporary accommodation, a flat over the LHA ──
const sydenham = property({ rent_pcm: Math.round(isel1 + 250) });
const pipClient = client({
  pip: true, lcwra: true, budget_pcm: Math.round(isel1 + 400), urgency: 'temp_accommodation', council: 'Newham or anywhere close by if not possible',
  notes: 'Ideally looking for a ground floor 1 bed flat or large studio if possible, and stairs are a difficulty for me.',
});
const hit = ruledMatch(sydenham, pipClient, { today });
check('the 1 bed over their LHA, within their budget, floor not recorded: offered', !!hit.match, JSON.stringify(hit));
check('it says the budget in the one line', /£250 over LHA, within their £[\d,]+ budget/.test(hit.match?.line ?? '') || /over LHA, within their/.test(hit.match?.line ?? ''), hit.match?.line);
check('and asks two things first: the floor and the extra money', ['Floor not known: ask first', 'Check they can pay'].every((x) => hit.match!.warnings.some((w) => w.tone === 'amber' && w.words.startsWith(x))));
check('it is recommended, not only listed', bestForClient(pipClient, matchesForApplicant(pipClient, [sydenham], { today })).length === 1);

// ── the budget counts only with money besides UC ──
check('on UC alone, a budget never lifts the LHA', ruledMatch(sydenham, client({ budget_pcm: 1700, council: 'Lewisham' }), { today }).hidden === 'over_lha');
check('nor when nobody knows what they get', ruledMatch(sydenham, client({ on_uc: null, pip: null, lcwra: null, work_status: null, budget_pcm: 2500, council: 'Lewisham' }), { today }).hidden === 'over_lha');
check('in work, it does', !!ruledMatch(sydenham, client({ work_status: 'full_time', budget_pcm: 2000, council: 'Lewisham' }), { today }).match);
check('PIP with no budget: over the LHA stays hidden', ruledMatch(sydenham, client({ pip: true, council: 'Lewisham' }), { today }).hidden === 'over_lha');
check('a budget under the rent does not reach it', ruledMatch(sydenham, client({ pip: true, budget_pcm: Math.round(isel1 + 100), council: 'Lewisham' }), { today }).hidden === 'over_lha');
check('a recorded top-up is used instead of the budget', ruledMatch(sydenham, client({ pip: true, budget_pcm: 2500, max_top_up: 0, council: 'Lewisham' }), { today }).hidden === 'over_lha');
setActiveSettings({ ...DEFAULT_SETTINGS, budgetOverLha: false });
check('switched off in Team settings: only a top-up counts', ruledMatch({ ...sydenham }, client({ pip: true, budget_pcm: 2500, council: 'Lewisham' }), { today }).hidden === 'over_lha');
setActiveSettings(DEFAULT_SETTINGS);
const fit = lhaFitOf(sydenham, pipClient)!;
check('within their budget is not "over their LHA"', fit.withinTopUp && !overTheirLha({ lha: fit }));

// ── floors ──
check('floor read from the notes', floorOf(property({ notes: 'Studio, 2nd floor, women only' })) === 2);
check('floor read from the address', floorOf(property({ address_line: 'Example Street, 3rd floor 1-bed' })) === 3);
check('a recorded floor wins, whatever the notes say of another flat', accessOf(property({ floor: 2, notes: 'Not Flat 6 (ground floor).' })) === 'stairs');
check('ground floor in the notes is step-free', accessOf(property({ notes: '1-bed flat, ground floor' })) === 'step_free');
check('a shared kitchen on the ground floor is not', accessOf(property({ notes: 'Communal kitchen on the ground floor' })) === 'unknown');
check('1st floor in the notes, no lift said: stairs', accessOf(property({ notes: '1st floor. Electric included.' })) === 'stairs');
check('"ask if there is a lift" is not a lift', accessOf(property({ notes: 'Ask if there is a lift' })) === 'unknown');
check('a lift in the notes is', accessOf(property({ floor: 4, notes: 'Has a lift' })) === 'step_free');
check('stairs in their own words: "I struggle with stairs"', clientNeeds(client({ notes: 'I struggle with stairs' })).needsStepFree && clientNeeds(client({ notes: 'I cannot climb stairs' })).needsStepFree);
const upstairs = property({ rent_pcm: 1000, notes: '2nd floor' });
check('upstairs with no lift recorded: never offered to them', ruledMatch(upstairs, pipClient, { today }).hidden === 'stairs');
const ground = property({ rent_pcm: 1100, notes: 'Ground floor' });
const plain = property({ rent_pcm: 900 });
const order = matchesForApplicant(pipClient, [plain, ground], { today });
check('one known to be ground floor comes before one nobody has checked', order[0]?.property === ground, order.map((x) => x.property.id).join());
check('a floor not known is never a Strong match', matchesForApplicant(client({ pip: true, notes: 'Sydenham, ground floor please' }), [plain], { today })[0]?.match.strength === 'good');
check('the message to them says the floor is being checked', askTheFloor(plain, pipClient)
  && /We are checking which floor it is on\./.test(clientMessage('Test Client', [plain], null, '{properties}', undefined, (p) => askTheFloor(p, pipClient)))
  && !/checking which floor/.test(clientMessage('Test Client', [plain], null, '{properties}', undefined, (p) => askTheFloor(p, client({})))));

// ── a home nobody recorded the size of ──
const noSize = property({ rent_pcm: 900, property_type: null, bedrooms: null, accommodation_type: null });
const sized = matchesForApplicant(client({ pip: true, notes: 'Sydenham, 1 bed' }), [noSize, property({ rent_pcm: 1100 })], { today });
check('they asked for a 1 bed: a known one comes before one with no size, which is only Possible', sized[0].property.bedrooms === 1 && sized[1]?.match.strength === 'possible', sized.map((x) => `${x.property.id} ${x.match.strength}`).join());

// ── places written in the council box ──
check('one council is just their council', placesInCouncilBox('Newham') === null && placesInCouncilBox('London Borough of Newham') === null && placesInCouncilBox('Southwark or surrounding areas.') === null
  && placesInCouncilBox('Hammersmith & Fulham') === null && placesInCouncilBox('Kingston upon Thames') === null && placesInCouncilBox(null) === null);
check('a list, areas, a district, a part of London: places they want', ['Harrow, Ealing, Greenford', 'Dulwich, Camberwell', 'SE6 or the surrounding areas', 'North London', 'Anywhere in London'].every((x) => placesInCouncilBox(x) !== null));
const listed = clientNeeds(client({ council: 'Hackney, Islington, Waltham Forest' }));
check('every one of them counts', ['Hackney', 'Islington', 'Waltham Forest'].every((b) => listed.wantedBoroughs.has(b)), [...listed.wantedBoroughs.keys()].join());
const except = clientNeeds(client({ council: 'Anywhere in London near transport except Croydon' }));
check('"except Croydon" is neither their council nor somewhere they want', except.councilBorough === null && !except.wantedBoroughs.has('Croydon'));
const notThere = clientNeeds(client({ council: 'I would like to stay in north London- No south East or East London.' }));
check('"no East London" is left out', notThere.wantedBoroughs.has('Barnet') && !notThere.wantedBoroughs.has('Newham') && !notThere.wantedBoroughs.has('Lewisham'), [...notThere.wantedBoroughs.keys()].join());
const nw = property({ address_line: '1 Example Road, Harrow HA1 2AA', postcode: 'HA1 2AA', borough: 'Harrow', rent_pcm: 1000 });
check('a home in the second place of the list is offered', !!ruledMatch(nw, client({ council: 'Greenwich, Harrow' }), { today }).match);
check('their council\'s neighbours still count, as before', targetsOf(client({ council: 'Greenwich, Harrow' })).brmas!.has('Inner South East London'));

// ── elsewhere, nearest first ──
const enfield = property({ address_line: '1 Example Road, Enfield EN1 1AA', postcode: 'EN1 1AA', borough: 'Enfield', rent_pcm: 900 });
const lewisham = property({ rent_pcm: 1100 });
const far = matchesForApplicant(client({ pip: true, urgency: 'temp_accommodation', council: 'Greenwich', notes: 'Eltham' }), [enfield, lewisham], { today });
check('in temporary accommodation: the nearer place first, though the far one is cheaper', far[0]?.property === lewisham, far.map((x) => x.property.borough).join());
check('and three are recommended when there are three', bestForClient(pipClient, matchesForApplicant(pipClient, [plain, ground, lewisham, enfield], { today })).length === 3);

// ── what comes close ──
const noBudget = client({ pip: true, council: 'Lewisham' });
const close = closeMatches(noBudget, [sydenham], { today });
check('PIP and no budget: the flat comes close, and says what to ask', close.length === 1 && /^£25\d over their LHA: ask what they can add each month$/.test(close[0].ask), JSON.stringify(close.map((x) => x.ask)));
check('with a budget but benefits not known: ask which', /ask if they have PIP, LCWRA or work$/.test(closeMatches(client({ on_uc: null, pip: null, lcwra: null, work_status: null, budget_pcm: 2500, council: 'Lewisham' }), [sydenham], { today })[0]?.ask ?? ''));
check('on UC alone, over the LHA never comes close', closeMatches(client({ council: 'Lewisham' }), [sydenham], { today }).length === 0);
check('a lot over is not close', closeMatches(noBudget, [property({ rent_pcm: Math.round(isel1 + 700) })], { today }).length === 0);
const two = property({ property_type: '2-Bed Flat', bedrooms: 2, rent_pcm: 1100 });
check('who is moving in not recorded: ask that', closeMatches(client({ household_type: null, bedrooms_needed: 2, council: 'Lewisham' }), [two], { today })[0]?.ask === '2 bed: ask who is moving in');
const studio = property({ property_type: 'Studio', bedrooms: 0, rent_pcm: 1000 });
const ensuite = property({ property_type: 'En-suite Studio', bedrooms: 0, accommodation_type: 'shared_kitchen', rent_pcm: 900 });
const studios = closeMatches(client({ council: 'Lewisham' }), [ensuite, studio], { today });
check('a studio of their own comes close to a 1 bed; one with a shared kitchen does not', studios.length === 1 && studios[0].property === studio, JSON.stringify(studios.map((x) => x.ask)));
check('another area: ask if they would live there', /ask if they would live there$/.test(closeMatches(client({ notes: 'Harrow only please' }), [property({ rent_pcm: 1000 })], { today })[0]?.ask ?? ''));
check('one marked not ready never comes close', closeMatches(noBudget, [{ ...sydenham, not_ready_at: '2026-12-20' }], { today }).length === 0);
check('nor to someone on ice', closeMatches(client({ pip: true, council: 'Lewisham', iced_at: '2026-12-20', iced_until: null }), [sydenham], { today }).length === 0);

const stretch = property({ rent_pcm: Math.round(isel1 + 500) });
const rich = client({ pip: true, budget_pcm: 2500, council: 'Lewisham', postcode_area: 'SE26' });
check('far over the LHA, though within the budget: after everything nearer to it', matchesForApplicant(rich, [stretch, { ...sydenham, postcode: 'SE13 5AA', address_line: '2 Test Road, London SE13 5AA' }], { today }).map((x) => x.property.rent_pcm).join() === `${sydenham.rent_pcm},${stretch.rent_pcm}`);

// ── the switches on their page ──
check('Show studios too: shown, marked', !!ruledMatch(studio, client({ council: 'Lewisham' }), { today, showStudios: true }).match?.warnings.some((w) => /they asked for a 1 bed/.test(w.words)));
check('and hidden without it', ruledMatch(studio, client({ council: 'Lewisham' }), { today }).hidden === 'wants_1bed');
const harrow = client({ notes: 'I want to live in Harrow' });
check('Show other areas: shown, as Possible', ruledMatch(property({ rent_pcm: 1000 }), harrow, { today, showElsewhere: true }).match?.strength === 'possible' && !ruledMatch(property({ rent_pcm: 1000 }), harrow, { today }).match);
check('offered only to someone held to their areas', heldToAreas(harrow) && !heldToAreas(client({ notes: 'Anywhere in London' })));
check('two adults still never see a studio, whatever is switched on', !ruledMatch(studio, client({ adults: 2, household_type: 'couple', council: 'Lewisham' }), { today, showStudios: true, showElsewhere: true }).match);

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nAll nothing-fits checks pass');
