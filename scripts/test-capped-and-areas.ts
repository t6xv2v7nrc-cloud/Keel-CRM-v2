// Checks for the limit on clients the benefit cap applies to, and for LHA areas nobody is sure of (1 January 2027, both
// from the owner: "why is a capped client being offered a 1.4k unit", "LHA uncertainties should be highlighted so I can
// edit it to the correct one"). Run with: npx tsx scripts/test-capped-and-areas.ts
import { backupsForApplicant, bestForClient, capFitOf, closeMatches, matchesForApplicant, matchesForProperty, ruledMatch } from '../src/lib/matchRules';
import type { RuleProperty } from '../src/lib/matchRules';
import { profileOf } from '../src/lib/clientProfile';
import { readNotes } from '../src/lib/readNotes';
import { areaDoubt, lhaAreaFor, rateFor, setPostcodeBrma } from '../src/lib/lha';
import { areasDisagree, areasToCheck, homesToFix } from '../src/lib/propertyHealth';
import { DEFAULT_SETTINGS, mergeSettings, setActiveSettings } from '../src/lib/settings';
import type { Applicant, Property } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, detail: unknown = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail && !ok ? `  (${typeof detail === 'string' ? detail : JSON.stringify(detail)})` : ''}`);
  if (!ok) failed += 1;
};
setActiveSettings(DEFAULT_SETTINGS);
const today = '2027-01-01', o = { today };
let id = 0, pid = 0;
const client = (p: Partial<Applicant> = {}): Applicant => ({
  id: `a${++id}`, full_name: 'Test Client', phone: null, email: null, date_of_birth: null, adults: 1, children: 0,
  benefit_type: null, referring_borough: null, source: 'website', referred_by: null, stage: 'referred',
  budget_pcm: null, lha_band: null, requirements: null, notes: 'A studio or 1 bed in Hackney', on_uc: true, pip: null, lcwra: null,
  council_registered: true, work_status: null, household_type: 'single', urgency: null, council: 'Hackney',
  officer_name: null, officer_email: null, officer_phone: null, housing_situation: null, consent: true,
  tier: null, created_at: '2026-12-20', updated_at: '2026-12-20', postcode_area: 'N16', age_band: '35_plus', benefit_cap: 'capped', max_top_up: null, ...p,
});
const INNER = 'Inner North London';
const home = (p: Partial<Property> = {}): RuleProperty & Property => ({
  id: `p${++pid}`, address_line: `Flat ${pid}, ${pid} Sample Road, London N16 6AA`, postcode: 'N16 6AA', area: null, borough: 'Hackney', property_type: 'Self-Contained Studio', bedrooms: null,
  rent_pcm: 1000, rent_text: null, furnished: null, notes: null, lha_area: INNER, accommodation_type: 'self_contained', suitable_for: [], floor: null, lift: null, status: 'void', ...p,
} as RuleProperty & Property);
const inner1 = rateFor(INNER, 1)!;
check('the 1 bed LHA there is well over the limit, or these checks prove nothing', inner1 > 1300, inner1);

// ── the home that started it: a studio just under the LHA, for a client who is capped ──
const dear = home({ rent_pcm: Math.floor(inner1) - 4 }), fair = home({ rent_pcm: 1100 });
const capped = client();
const hit = ruledMatch(dear, capped, o);
check('a capped client is not offered it, though it is within their LHA', !hit.match && hit.hidden === 'over_cap', hit.hidden ?? 'offered');
check('and is told the limit', /benefit cap applies, so up to £1,100$/.test(hit.why ?? ''), hit.why);
check('nor with Show over LHA on', ruledMatch(dear, capped, { ...o, showOverLha: true }).hidden === 'over_cap');
check('nor from the home\'s own list of clients', matchesForProperty(dear, [capped], o).length === 0);
check('at the limit is offered', !!ruledMatch(fair, capped, o).match);
check('a pound over is not', ruledMatch(home({ rent_pcm: 1101 }), capped, o).hidden === 'over_cap');
check('where their LHA is lower, that is still the limit', ruledMatch(home({ rent_pcm: 1100, postcode: 'CR0 1AA', address_line: '1 Sample Road CR0 1AA', borough: 'Croydon', lha_area: 'Outer South London' }), client({ notes: 'Croydon', council: 'Croydon', postcode_area: 'CR0' }), o).hidden === 'over_lha');
check('the same client not capped is offered it, as before', !!ruledMatch(dear, client({ benefit_cap: 'not_capped' }), o).match);
check('PIP lifts it, whatever is recorded', !!ruledMatch(dear, client({ pip: true }), o).match);
check('LCWRA lifts it too', !!ruledMatch(dear, client({ lcwra: true }), o).match);

const back = backupsForApplicant(capped, [dear], o)[0];
check('it waits in Back-up homes with that one reason', back?.match.stops.map((s) => s.rule).join() === 'over_cap', back?.match.stops);
check('and is never among the best few', bestForClient(capped, matchesForApplicant(capped, [dear, fair], o)).map((x) => x.property.id).join() === fair.id);
check('£336 over is not "close"', closeMatches(capped, [dear], o).length === 0);
const near = closeMatches(capped, [home({ rent_pcm: 1200 })], o);
check('£100 over is, and says to ask the council', near.length === 1 && /^£100 over what the benefit cap leaves them: ask if the council can help/.test(near[0].ask), near[0]?.ask);

// ── a top-up, a budget, work ──
check('a top-up they said they can pay counts', !!ruledMatch(home({ rent_pcm: 1250 }), client({ max_top_up: 150 }), o).match && ruledMatch(home({ rent_pcm: 1251 }), client({ max_top_up: 150 }), o).hidden === 'over_cap');
check('and is named when it is not enough', /up to £1,100 and their £50 top-up/.test(ruledMatch(dear, client({ max_top_up: 50 }), o).why ?? ''), ruledMatch(dear, client({ max_top_up: 50 }), o).why);
check('a budget on UC alone never does', ruledMatch(dear, client({ budget_pcm: 1500 }), o).hidden === 'over_cap');

// ── nobody knows yet whether they are capped ──
const ask = ruledMatch(dear, client({ benefit_cap: null }), o).match;
check('not known: still offered, with a question to ask first', !!ask?.warnings.some((w) => w.tone === 'amber' && /^Ask if the benefit cap applies: if it does, this is £\d+ over their limit$/.test(w.words)), ask?.warnings);
check('within the limit there is nothing to ask', !ruledMatch(fair, client({ benefit_cap: null }), o).match!.warnings.some((w) => /benefit cap/i.test(w.words)));
check('someone working is not asked', !ruledMatch(dear, client({ benefit_cap: null, work_status: 'full_time' }), o).match!.warnings.some((w) => /benefit cap/i.test(w.words)));

// ── the limit is a setting, one for a single person and one for couples and families ──
const family = client({ household_type: 'family', adults: 1, children: 1, notes: 'A 2 bed in Hackney', age_band: null });
const two = home({ property_type: '2-Bed Flat', bedrooms: 2, rent_pcm: 1500 });
check('a capped family is held to it too', ruledMatch(two, family, o).hidden === 'over_cap', ruledMatch(two, family, o).hidden);
setActiveSettings(mergeSettings({ cappedRent: { family: 1600 } }, undefined));
check('a higher limit for families lets it through, and leaves single people alone', !!ruledMatch(two, family, o).match && ruledMatch(dear, capped, o).hidden === 'over_cap');
setActiveSettings(mergeSettings({ cappedRent: { single: 0, family: 0 } }, undefined));
check('0 turns it off: offered, with the old "check the rent" note', !!ruledMatch(dear, capped, o).match && capFitOf(dear, capped) === null);
setActiveSettings(DEFAULT_SETTINGS);

// ── the Profile card says the same thing as the list ──
const profile = profileOf(capped, { properties: [dear, fair], today });
const place = profile.places.find((x) => x.brma === INNER);
check('Where to place them counts only the home under the limit', place?.fits === 1 && place.best?.rent === 1100, place);
check('and knows the limit', profile.benefits.capLimit === 1100);
check('with only the dear one, nothing fits', profileOf(capped, { properties: [dear], today }).places.every((x) => x.fits === 0));
check('what matching picked up says it', readNotes(capped).understood.includes('Up to £1,100 (benefit cap)'), readNotes(capped).understood);

// ── LHA areas nobody is sure of ──
const AREAS: Array<[string, string[]]> = [
  ['TBC: Outer South London (£950) or Outer South West London (£1,200)', ['Outer South London', 'Outer South West London']],
  ['TBC: Inner South West London (£1,420) or Outer South West London (£1,200)', ['Inner South West London', 'Outer South West London']],
  ['TBC: Inner South East London (£1,950) or Central London (£2,160.02)', ['Inner South East London', 'Central London']],
  ['TBC: Chelmsford (£795) or Colchester (£625)', ['Chelmsford', 'Colchester']],
  ['Guildford / Walton (both £950)', ['Guildford', 'Walton']],
];
for (const [words, options] of AREAS) {
  const d = areaDoubt(home({ lha_area: words }));
  check(`"${words}" is a question with both areas to tap`, d?.kind === 'open' && d.options.join() === options.join() && d.why.startsWith(`It could be ${options.join(' or ')}.`), d);
}
check('words that name one area and leave nothing open are that area', areaDoubt(home({ lha_area: 'Outer South West London (3-bed rate)' })) === null && lhaAreaFor(home({ lha_area: 'Outer South West London (3-bed rate)' }))?.brma === 'Outer South West London');
check('"TBC: " and one area is still a question', areaDoubt(home({ lha_area: 'TBC: Outer North London' }))?.options[0] === 'Outer North London');
const room = areaDoubt(home({ lha_area: 'TBC (room: under-35s get the shared rate)' }));
check('TBC with no area named: Keel\'s estimate first', room?.kind === 'open' && room.options[0] === room.using && /marked to be confirmed/.test(room.why), room);
const guess = areaDoubt(home({ lha_area: null }));
check('nobody has said: a guess, from its postcode', guess?.kind === 'guess' && guess.options[0] === guess.using && /^Nobody has checked it\. .+ is Keel's estimate from N16\.$/.test(guess.why), guess);
check('set by hand: certain', areaDoubt(home()) === null);
check('nothing to go by', areaDoubt(home({ lha_area: null, postcode: null, borough: null, address_line: 'Flat 1' }))?.kind === 'missing');
setPostcodeBrma([{ postcode_prefix: 'N16', brma: 'Inner East London' }]);
check('a district corrected by hand settles every home in it', areaDoubt(home({ lha_area: null })) === null && lhaAreaFor(home({ lha_area: null }))?.brma === 'Inner East London');
setPostcodeBrma([]);

const unsure = home({ lha_area: 'TBC: Inner North London or Inner East London' });
check('a match says so, naming both', !!ruledMatch(unsure, client({ benefit_cap: 'not_capped' }), o).match?.warnings.some((w) => w.words === 'LHA area not certain: it could be Inner North London or Inner East London'), ruledMatch(unsure, client({ benefit_cap: 'not_capped' }), o).match?.warnings);
check('and the Profile counts it', profileOf(client(), { properties: [{ ...unsure, rent_pcm: 1000 }], today }).places.find((x) => x.fits)?.unsure === 1);

const cr = (n: string, x: Partial<Property> = {}) => home({ address_line: `${n}, 5 Sample Lane, Mitcham CR4 4ZZ`, postcode: 'CR4 4ZZ', borough: 'Merton', lha_area: AREAS[0][0], ...x });
const all = [cr('Flat 1'), cr('Flat 2'), home({ lha_area: null }), home(), home({ lha_area: null, postcode: null, borough: null, address_line: 'Flat 1' }), home({ lha_area: null, status: 'let' })];
const groups = areasToCheck(all);
check('the list: homes at one postcode together, questions first, nothing settled or let', groups.map((g) => `${g.doubt.kind}${g.homes.length}`).join() === 'open2,guess1,missing1', groups.map((g) => `${g.doubt.kind}${g.homes.length}`));
const fixes = { providers: [], deals: [] };
check('the same homes as on Data health and Properties', groups.reduce((n, g) => n + g.homes.length, 0) === homesToFix('doubt', all, fixes).length + homesToFix('area', all, fixes).length);
const far = [home({ address_line: '1 Sample Street NW10 6AA', postcode: 'NW10 6AA' }), home({ address_line: '2 Sample Street NW10 6BB', postcode: 'NW10 6BB', lha_area: 'North West London' }), home()];
check('two near each other set to different areas: both to look at', areasDisagree(far).length === 2 && areasDisagree(far)[0].options.join() === 'Inner North London,North West London');
check('alike, or far apart: nothing to say', areasDisagree([home(), home()]).length === 0);

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
