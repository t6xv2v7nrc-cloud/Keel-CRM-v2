// Checks for family homes (December 2026): the rate a family is paid comes from who is moving in, not only from the
// size they asked for; a family home never goes to a client whose household is not known; one bedroom fewer than
// they are paid for is offered with a check; over their LHA is never recommended. Run with: npx tsx scripts/test-family-matching.ts
import { hiddenWords, hiddenForProperty, matchesForProperty, overTheirLha, ruledMatch } from '../src/lib/matchRules';
import type { RuleProperty } from '../src/lib/matchRules';
import { clientNeeds, paidRoomsOf } from '../src/lib/propertyMatch';
import { rateOf } from '../src/lib/clientProfile';
import { isWorking } from '../src/lib/search';
import { readHouseholdText } from '../src/lib/readNotes';
import { rateFor } from '../src/lib/lha';
import { DEFAULT_SETTINGS, setActiveSettings } from '../src/lib/settings';
import type { Applicant } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};
setActiveSettings({ ...DEFAULT_SETTINGS, showPossibleMatches: true, ucOnlyCapFollowsLha: true });
const today = '2026-12-21';
let id = 0;
const client = (p: Partial<Applicant>): Applicant => ({
  id: `a${++id}`, full_name: `Client ${id}`, phone: null, email: null, date_of_birth: null, adults: 1, children: 0,
  benefit_type: null, referring_borough: null, source: 'website', referred_by: null, stage: 'referred',
  budget_pcm: null, lha_band: null, requirements: null, notes: null, on_uc: true, pip: false, lcwra: false,
  council_registered: null, work_status: 'not_working', household_type: null, urgency: null, council: null,
  officer_name: null, officer_email: null, officer_phone: null, housing_situation: null, consent: true,
  tier: null, created_at: '2026-12-01', updated_at: '2026-12-01', postcode_area: null, age_band: null, benefit_cap: null,
  bedrooms_needed: null, ...p,
} as Applicant);
let pid = 0;
const home = (p: Partial<RuleProperty>): RuleProperty => ({
  id: `p${++pid}`, address_line: `${pid} Test Road`, postcode: 'KT3 6DD', area: null, borough: null, property_type: '2-Bed Flat',
  bedrooms: 2, rent_pcm: 1000, rent_text: null, furnished: null, notes: null, lha_area: null, accommodation_type: 'self_contained',
  suitable_for: ['families'], ...p,
});

// ── The bedrooms a family is paid for ──
check('a parent and a child: 2', paidRoomsOf(1, 1, null).size === 2);
check('a couple and three children: 3', paidRoomsOf(2, 3, null).size === 3);
check('asked for less than the household is paid for: still paid for the household (couple, 3 boys, asked 2: 3)', paidRoomsOf(2, 3, 2).size === 3);
check('asked for more than the household can be paid for: the most it can (parent and a child, asked 3: 2)', paidRoomsOf(1, 1, 3).size === 2);
check('asked within what the household can be paid for: believed (parent and 2 children, asked 3: 3)', paidRoomsOf(1, 2, 3).size === 3);
check('children not known: what they asked is believed, up to 4', paidRoomsOf(1, 1, 3, false).size === 3 && paidRoomsOf(1, 1, 6, false).size === 4);
check('LHA stops at 4 bedrooms', paidRoomsOf(2, 7, null).size === 4);
check('another adult (a grown-up son) is a bedroom of his own', paidRoomsOf(3, 2, null).size === 3);

// ── "Employed" is working ──
check('"employed" and "self employed" count as working', isWorking({ work_status: 'employed' }) && isWorking({ work_status: 'self_employed' }) && isWorking({ work_status: 'full_time' }) && !isWorking({ work_status: 'not_working' }));

// ── A couple with three boys who asked for a 2 bed, one of them working: paid the 3 bed rate ──
const osw3 = rateFor('Outer South West London', 3)!;
const osw2 = rateFor('Outer South West London', 2)!;
const kingston = home({ rent_pcm: osw3 - 5, postcode: 'KT3 6DD', borough: 'Kingston upon Thames' });
const boys = client({ household_type: 'family', adults: 2, children: 3, work_status: 'employed', bedrooms_needed: 2, council: 'Kingston upon Thames',
  notes: '2 or 3 bedrooms please. I work full time, my wife is on universal credit and we have 3 kids.' });
const boysRate = rateOf(boys, today);
check('their rate is the 3 bed rate', boysRate.size.value === 3, JSON.stringify(boysRate.size));
check('the Profile says why: their household, and what they asked', /2 adults and 3 children/.test(boysRate.size.why ?? '') && /asked for 2/.test(boysRate.size.why ?? ''), boysRate.size.why);
check('working: not held to "UC alone"', clientNeeds(boys).capFollowsLha === false && clientNeeds(boys).rentCap === null);
const boysHere = ruledMatch(kingston, boys, { today });
check('a 2 bed under their 3 bed rate: offered', !!boysHere.match, JSON.stringify({ hidden: boysHere.hidden, why: boysHere.why }));
check('with an amber check that they are happy to share', boysHere.match?.warnings.some((w) => w.tone === 'amber' && /Paid the 3 bed rate, this has 2 bedrooms: check they are happy to share/.test(w.words)) ?? false,
  JSON.stringify(boysHere.match?.warnings));
check('the line says it is under their 3 bed LHA', /under their 3 bed LHA/.test(boysHere.match?.line ?? ''), boysHere.match?.line);
check('the same family asked for a 2 bed and paid for 2 would have been over: the rate is what changed', kingston.rent_pcm! > osw2);

// ── Who is moving in, not known: never a family home ──
const unknown = client({ notes: 'Two bedroom property please', bedrooms_needed: 2, council: 'Greenwich' });
const se18 = home({ postcode: 'SE18 1TD', rent_pcm: rateFor('Outer South East London', 2)! - 10 });
const u = ruledMatch(se18, unknown, { today });
check('household not recorded: a 2 bed is held back', !u.match && u.hidden === 'household', JSON.stringify(u));
check('and says why', /who is moving in is not recorded/.test(u.why ?? ''), u.why ?? '');
const oneBed = home({ postcode: 'SE18 1TD', property_type: '1-Bed Flat', bedrooms: 1, suitable_for: [], rent_pcm: rateFor('Outer South East London', 1)! - 10 });
check('a 1 bed is not held back for it', ruledMatch(oneBed, unknown, { today }).hidden !== 'household');
check('"single mum" in their words makes them a family: a 2 bed is offered', !!ruledMatch(se18, client({ notes: 'I am a single mum looking for a 2 bedroom in Greenwich', bedrooms_needed: 2 }), { today }).match);

// ── A parent with a child who asked for a 1 bed is still paid the 2 bed rate ──
const mum = client({ household_type: 'family', bedrooms_needed: 1, notes: 'single mother looking for a 1 bedroom flat in Greenwich' });
check('single mother asking for a 1 bed: paid the 2 bed rate', rateOf(mum, today).size.value === 2);

// ── Too small, by what they asked or need ──
const three = client({ household_type: 'family', children: 2, bedrooms_needed: 3, notes: 'Need a 3 bedroom house in Greenwich, my son cannot share' });
check('asked for 3: a 2 bed is not offered', !ruledMatch(se18, three, { today }).match);
const twoKids = client({ household_type: 'family', children: 2, notes: 'Greenwich please' });
check('not asked, two children: a 2 bed fits with no check', !!ruledMatch(se18, twoKids, { today }).match
  && !ruledMatch(se18, twoKids, { today }).match!.warnings.some((w) => /happy to share/.test(w.words)));

// ── Over their LHA: hidden on UC alone, never recommended, listed last ──
const dear = home({ postcode: 'SE18 1TD', rent_pcm: rateFor('Outer South East London', 3)! + 150, suitable_for: [] });
const ucFamily = client({ household_type: 'family', children: 2, notes: 'Greenwich, 2 bed' });
check('UC alone, over their LHA: hidden even with Show over LHA', ruledMatch(dear, ucFamily, { today, showOverLha: true }).hidden === 'over_lha');
const pipFamily = client({ household_type: 'family', children: 2, pip: true, notes: 'Greenwich, 2 bed' });
const fitFamily = client({ household_type: 'family', children: 2, notes: 'Greenwich, 2 bed' });
const fair = home({ postcode: 'SE18 1TD', rent_pcm: rateFor('Outer South East London', 2)! - 20, suitable_for: [] });
const overShown = ruledMatch(fair, pipFamily, { today, showOverLha: true }).match;
check('within their LHA: not over', !!overShown && !overTheirLha(overShown));
const pipOver = ruledMatch(dear, pipFamily, { today, showOverLha: true }).match;
check('PIP, over their LHA, Show over LHA on: listed, marked over', !!pipOver && overTheirLha(pipOver));
const both = matchesForProperty(home({ postcode: 'SE18 1TD', rent_pcm: rateFor('Outer South East London', 2)! + 100, suitable_for: [] }),
  [client({ household_type: 'family', children: 2, pip: true, notes: 'Greenwich, 2 bed', urgency: 'homeless_tonight' }),
    client({ household_type: 'family', children: 2, pip: true, max_top_up: 150, notes: 'Greenwich, 2 bed' })], { today, showOverLha: true });
check('someone it fits (within their top-up) comes before someone it is over for, however urgent', both.length === 2 && !overTheirLha(both[0]) && overTheirLha(both[1]),
  both.map((m) => `${m.applicant.full_name}:${overTheirLha(m)}`).join(', '));

// ── Reading a family from the way the team writes notes ──
const typeOfText = (t: string) => readHouseholdText(t)?.type ?? null;
check('"Family, needs 2 to 3 bed." is a family', typeOfText('Family, needs 2 to 3 bed.') === 'family');
check('"for me and my family" is a family', typeOfText('Looking for a home for me and my family') === 'family');
check('"my family and I" is a family', typeOfText('My family and I need a 2 bed') === 'family');
check('"near my family" is not', typeOfText('I want to be near my family in Harrow') !== 'family');
check('"my family lives in Harrow" is not', typeOfText('my family lives in Harrow so I want to be near them') !== 'family');
check('"close to family" is not', typeOfText('I want to be close to family') !== 'family');

// ── What a property says about who it held back ──
const held = hiddenWords(hiddenForProperty(se18, [unknown, three, client({ notes: '2 bed in Greenwich', bedrooms_needed: 2 })], { today }));
check('the property says who it held back and why', /2 who is moving in not recorded/.test(held), held);

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nAll passed');
