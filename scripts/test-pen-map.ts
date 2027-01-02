// The drawn map of London on Properties: every home and every client is counted once in the right place, and the number on a
// borough, its table and the list it opens always agree. Then the drawing: no gaps between boroughs, and quick to work out.
// Every home and person here is made up. Run: npx tsx scripts/test-pen-map.ts
import { bucketsOf } from '../src/lib/buckets';
import { propertyCounts } from '../src/lib/counts';
import { clientAreas } from '../src/lib/geo';
import { LONDON_BOROUGHS } from '../src/lib/london';
import { boroughUnder, crossed, FRAME, labelBox, patch, penBoroughs, shading, thames, wobble } from '../src/lib/penDrawing';
import { ANYWHERE, canOffer, clientPlaces, clientsAt, clientsIn, clientSize, gapWord, homePlace, homesAt, homesIn, homeSize, homesWords, isOutside, levelOf, linesUnder, lookingNow, MAP_VIEWS, mapSums, NOT_LONDON, NOWHERE, OUTSIDE, sentence,
  shownValue, SIZES, spoken, tableFor, topFive, valueAt, wantedPlace, wantsPlace, wantsWords } from '../src/lib/penMap';
import type { SizePick } from '../src/lib/penMap';
import { askForHomes } from '../src/lib/requests';
import { DEFAULT_FILTERS, filtersFromParams, filtersToParams } from '../src/lib/search';
import { DEFAULT_SETTINGS, mergeSettings, setActiveSettings } from '../src/lib/settings';
import type { Applicant, Deal, Property } from '../src/lib/types';

let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || got === undefined ? '' : `  got ${JSON.stringify(got)}`}`); if (!ok) failed += 1; };
setActiveSettings(DEFAULT_SETTINGS);

const now = new Date(2027, 0, 6, 11);
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
let id = 0;
const home = (x: Partial<Property> = {}): Property => ({ id: `h${++id}`, address_line: `Flat ${id}, 1 Sample Road`, postcode: null, area: null, borough: 'Lewisham', property_type: 'Studio', bedrooms: 0, rent_pcm: 1100, rent_text: null,
  status: 'void', not_ready_at: null, notes: null, furnished: null, created_at: ago(3), ...x }) as unknown as Property;
const client = (x: Partial<Applicant> = {}): Applicant => ({ id: `c${++id}`, full_name: `Test Person ${id}`, stage: 'referred', phone: '07700900123', email: null, date_of_birth: '1980-01-01', adults: 1, children: 0, household_type: 'single',
  notes: null, requirements: null, on_uc: true, pip: null, lcwra: true, benefit_cap: 'not_capped', postcode_area: null, council: 'Harrow', referring_borough: null, tier: 2, tier_locked: true, next_call_at: null, iced_at: null, iced_until: null,
  nominated_at: null, last_contact_at: null, last_inbound_at: null, last_outreach_at: null, created_at: ago(3), updated_at: ago(3), stage_changed_at: null, ...x }) as unknown as Applicant;
const deal = (a: Applicant, status: Deal['status'], x: Partial<Deal> = {}): Deal => ({ id: `d${++id}`, applicant_id: a.id, property_id: 'p1', address: 'Flat 1, 1 Sample Road', status, viewing_at: null, move_in_on: null,
  fell_through_reason: null, viewing_outcome: null, outcome_at: null, outcome_sent_to_officer_at: null, created_at: ago(5), updated_at: ago(2), ...x }) as unknown as Deal;

// ── which homes ──
check('only Available homes count: not under offer, let, withdrawn or Not ready', canOffer(home()) && !canOffer(home({ status: 'under_offer' })) && !canOffer(home({ status: 'let' })) && !canOffer(home({ not_ready_at: ago(1) })));
const place = (x: Partial<Property>) => homePlace(home({ borough: null, ...x }));
check('a borough by any spelling', place({ borough: 'Kingston' }) === 'Kingston upon Thames' && place({ borough: 'LB of Harrow' }) === 'Harrow');
check('a borough from the postcode alone', place({ postcode: 'SE13 5AA' }) === 'Lewisham', place({ postcode: 'SE13 5AA' }));
const outside: Array<[string, Partial<Property>]> = [['Herts', { borough: 'Watford' }], ['Herts', { postcode: 'AL1 1AA' }], ['Essex', { borough: 'Thurrock (Essex)' }], ['Essex', { postcode: 'SS1 1AA' }], ['Kent', { postcode: 'ME1 1AA' }],
  ['Surrey', { postcode: 'GU1 1AA' }], ['Berks', { borough: 'Slough' }], ['Sussex', { postcode: 'RH10 1AA' }], ['Sussex', { borough: 'Brighton' }], ['Further', { postcode: 'LU1 1AA' }], ['Further', { borough: 'Bournemouth' }], ['Further', { borough: 'Norwich' }], ['Further', { postcode: 'B1 1AA' }]];
const wrong = outside.filter(([want, x]) => place(x) !== want);
check('homes outside London each have a label', wrong.length === 0, wrong.map(([w, x]) => [w, place(x)]));
check('one Keel cannot place is said so, not guessed', place({ address_line: 'Sample House' }) === null && place({ borough: 'To be confirmed' }) === null);
check('a room, a studio and a 1 bed are one size', ['Room in shared house', 'Studio', 'En-suite studio', '1-Bed Flat'].every((t) => homeSize(home({ property_type: t, bedrooms: t.startsWith('1') ? 1 : null })) === '1'));
check('2 bed, 3 bed, 5 bed, and not stated', homeSize(home({ property_type: '2 bed flat', bedrooms: 2 })) === '2' && homeSize(home({ property_type: 'House', bedrooms: 3 })) === '3' && homeSize(home({ property_type: 'House', bedrooms: 5 })) === '3' && homeSize(home({ property_type: null, bedrooms: null })) === null);

// ── which clients, and where ──
const at = (x: Partial<Applicant>) => clientPlaces(client(x)).sort().join();
check('three boroughs named: in all three', at({ notes: 'Lewisham, Croydon or Southwark please' }) === 'Croydon,Lewisham,Southwark', at({ notes: 'Lewisham, Croydon or Southwark please' }));
check('a neighbourhood and a postcode are in their boroughs', at({ notes: 'Golders Green or SE13' }) === 'Barnet,Lewisham', at({ notes: 'Golders Green or SE13' }));
check('the postcode area they want counts, a whole one too', at({ postcode_area: 'SE13' }) === 'Lewisham' && at({ postcode_area: 'UB' }) === 'Ealing,Hillingdon', at({ postcode_area: 'UB' }));
check('named nowhere: their council', at({ council: 'Harrow' }) === 'Harrow' && clientAreas(client()).said === 'council');
check('anywhere in London: in no borough, whoever their council is', at({ council: 'Harrow', notes: 'Anywhere in London is fine' }) === '' && clientAreas(client({ notes: 'Anywhere in London is fine' })).said === 'anywhere');
check('anywhere, but one named: the one named', at({ notes: 'Ideally Lewisham, but anywhere really' }) === 'Lewisham');
check('nothing said at all: in no borough', at({ council: null }) === '' && clientAreas(client({ council: null })).said === 'nothing');
check('a council outside London is a label', at({ council: 'Watford' }) === 'Herts' && at({ council: null, notes: 'Slough or Ealing' }) === 'Berks,Ealing');
check('the districts to shade go with them', clientAreas(client({ notes: 'N12 or Brent' })).exact.join() === 'N12' && clientAreas(client({ notes: 'N12 or Brent' })).broad.join() === 'NW2,NW10,HA0,HA9',
  clientAreas(client({ notes: 'N12 or Brent' })));
check('sizes: one person or a couple, a family by the bedrooms they are paid for, and nobody known', clientSize(client()) === '1' && clientSize(client({ household_type: 'couple', adults: 2 })) === '1'
  && clientSize(client({ household_type: 'family', children: 1 })) === '2' && clientSize(client({ household_type: 'family', children: 3 })) === '3' && clientSize(client({ household_type: null })) === null);

const ready = client(), due = client({ next_call_at: '2027-01-05' }), cooled = client({ created_at: ago(40) }), iced = client({ iced_at: ago(2) }), unknown = client({ household_type: null }), housed = client({ stage: 'placed' as Applicant['stage'] });
const seeing = client({ next_call_at: '2027-01-05' }), fell = client({ next_call_at: '2027-01-05' }), dueUnknown = client({ next_call_at: '2027-01-05', household_type: null });
const few = [ready, due, cooled, iced, unknown, housed, seeing, fell, dueUnknown];
const fewDeals = [deal(seeing, 'viewing', { viewing_at: new Date(2027, 0, 9, 15).toISOString() }), deal(fell, 'fell_through')];
check('clients counted: Ready to match and Do today, less anyone already going for a home', lookingNow(few, { deals: fewDeals, now }).map((a) => a.id).sort().join() === [ready, due, fell, dueUnknown].map((a) => a.id).sort().join(),
  lookingNow(few, { deals: fewDeals, now }).map((a) => a.full_name));

// ── a busy week: every number, table and list ──
const all = [...LONDON_BOROUGHS];
let seed = 7;
const r = (n: number) => { seed = (seed * 1664525 + 1013904223) % 4294967296; return Math.floor((seed / 4294967296) * n); };
const types: Array<[string | null, number | null]> = [['Studio', 0], ['Room in shared house', null], ['1 bed flat', 1], ['2 bed flat', 2], ['3 bed house', 3], ['4 bed house', 4], [null, null]];
const where: Array<Partial<Property>> = [...all.map((b) => ({ borough: b })), ...outside.map(([, x]) => ({ borough: null, ...x })), { borough: null, address_line: 'Sample House' }];
const homes = Array.from({ length: 260 }, () => { const [property_type, bedrooms] = types[r(7)]; return home({ ...where[r(where.length)], property_type, bedrooms, status: (['void', 'void', 'void', 'under_offer', 'let'] as const)[r(5)], not_ready_at: r(8) === 0 ? ago(1) : null }); });
const asks = ['', '', 'Anywhere in London', 'Anywhere', ...all, 'north London', 'Watford', 'AL1', 'Lewisham, Croydon or Southwark', 'Slough or Ealing'];
const people = Array.from({ length: 400 }, () => { const k = r(4); return client({ notes: asks[r(asks.length)] || null, council: r(3) ? all[r(33)] : null, household_type: k === 3 ? null : (['single', 'couple', 'family'] as const)[k], children: k === 2 ? 1 + r(5) : 0, adults: k === 1 ? 2 : 1,
  created_at: ago(r(45)), next_call_at: r(3) === 0 ? '2027-01-05' : null }); });
const deals = people.filter(() => r(5) === 0).map((a) => deal(a, (['viewing', 'offered', 'sent', 'interested', 'fell_through'] as const)[r(5)], { viewing_at: new Date(2027, 0, 9, 15).toISOString() }));
const looking = lookingNow(people, { deals, now });
const sums = mapSums(homes, looking);
const sizes: SizePick[] = ['any', ...SIZES.map((s) => s.key)];
const places = [...all, ...OUTSIDE];

const counts = propertyCounts(homes), notReady = homes.filter((p) => p.status === 'void' && p.not_ready_at).length;
const shownHomes = places.reduce((n, p) => n + homesAt(sums, p, 'any'), 0) + sums.nowhere.any;
check('every home to offer is in a borough, in a label or said to have no area: Available less Not ready', shownHomes === counts.available - notReady && shownHomes === sums.allHomes.any && shownHomes > 100, [shownHomes, counts.available, notReady]);
check('the same for each size', SIZES.every((s) => places.reduce((n, p) => n + homesAt(sums, p, s.key), 0) + sums.nowhere[s.key] === sums.allHomes[s.key]));
check('homes of no known size count under Any size only, and the page says how many', sums.allHomes.any > SIZES.reduce((n, s) => n + sums.allHomes[s.key], 0)
  && !!linesUnder(sums, 'homes', 'any').find((l) => l.key === 'homesNoSize')?.words.includes(String(sums.allHomes.any - SIZES.reduce((n, s) => n + sums.allHomes[s.key], 0))));
const off: string[] = [];
for (const view of MAP_VIEWS.map((v) => v.key)) for (const p of places) for (const s of sizes) {
  const h = homesIn(homes, p, s).length, c = clientsIn(looking, p, s).length, v = valueAt(sums, view, p, s);
  if (v !== (view === 'homes' ? h : view === 'clients' ? c : h - c)) off.push(`${view} ${p} ${s}`);
  const t = tableFor(sums, p, s);
  if (t.reduce((n, x) => n + x.homes, 0) !== h || t.reduce((n, x) => n + x.clients, 0) !== c || t.some((x) => x.gap !== null && x.gap !== x.homes - x.clients)) off.push(`table ${p} ${s}`);
}
check('the number, its table and the list it opens agree, in every view, place and size', off.length === 0, off.slice(0, 4));
check('the lines under the map open exactly who they count', sizes.every((s) => clientsIn(looking, ANYWHERE, s).length === sums.anywhere[s] && clientsIn(looking, NOT_LONDON, s).length === sums.outside[s] && homesIn(homes, null, s).length === sums.allHomes[s]));
check('everyone is in a borough, a label or a line', looking.every((a) => places.some((p) => wantsPlace(a, p)) !== wantsPlace(a, ANYWHERE)) && sums.people.any === looking.length && looking.length > 100, looking.length);
const inTwo = bucketsOf(people, { deals, now });
check('nobody from another bucket is counted', looking.every((a) => ['ready', 'today'].includes(inTwo.of.get(a.id)!.bucket)) && inTwo.by.ready.every((p) => looking.includes(p.applicant)));
check('the same people at any size are never fewer than at one', places.every((p) => clientsAt(sums, p, 'any') >= SIZES.reduce((n, s) => n + clientsAt(sums, p, s.key), 0)));

// ── words ──
check('four levels: 1 to 2, 3 to 4, 5 to 6, 7 or more', [0, 1, 2, 3, 4, 5, 6, 7, 30].map(levelOf).join() === '0,1,1,2,2,3,3,4,4' && levelOf(-7) === 4);
check('a gap says which way in words and a sign, never "needed"', shownValue('gaps', 3) === '+3' && shownValue('gaps', -2) === '−2' && shownValue('homes', 9) === '9' && gapWord(-2) === '2 short' && gapWord(3) === '3 spare' && gapWord(0) === 'even');
check('read out as a place and a number', spoken('homes', 'Lewisham', 9) === 'Lewisham, 9 homes' && spoken('homes', 'Lewisham', 1) === 'Lewisham, 1 home' && spoken('gaps', 'Croydon', -4) === 'Croydon, 4 short' && spoken('homes', 'Herts', 9) === 'Hertfordshire, outside London, 9 homes', spoken('homes', 'Herts', 9));
check('one plain sentence for each view and size', sizes.every((s) => MAP_VIEWS.every((v) => sentence(sums, v.key, s).endsWith('.'))) && sentence(mapSums([home(), home({ borough: 'Watford' })], []), 'homes', 'any') === '1 home in London and 1 outside. More shading means more homes.'
  && sentence(mapSums([], []), 'homes', '2') === 'No homes that size to offer just now.');
check('the map says it out loud when someone counts twice, and how many would go anywhere', sentence(sums, 'clients', 'any').includes('is in all three') && linesUnder(sums, 'clients', 'any').some((l) => l.key === 'anywhere' && l.words.startsWith(`${sums.anywhere.any} more clients would go anywhere in London`)));
check('the top five: most homes, most wanted, furthest short, boroughs only', MAP_VIEWS.every(({ key }) => { const t = topFive(sums, key, 'any'); return t.length === 5 && t.every((x, i) => !isOutside(x.place) && valueAt(sums, key, x.place, 'any') === x.n && (i === 0 || Math.abs(t[i - 1].n) >= Math.abs(x.n)) && (key !== 'gaps' || x.n < 0)); }));
check('the address takes a place Keel knows, and nothing else', wantedPlace('Lewisham') === 'Lewisham' && wantedPlace('Herts') === 'Herts' && wantedPlace('anywhere') === ANYWHERE && wantedPlace('Atlantis') === null && wantedPlace(null) === null);
check('a list of homes says which they are', homesWords('Lewisham', '2') === 'To offer in Lewisham, 2 bed' && homesWords('Further', 'any') === 'To offer further away' && homesWords(NOWHERE, 'any') === 'To offer, area not known' && homesIn(homes, NOWHERE, 'any').length === sums.nowhere.any);
check('the Pipeline says who they are', wantsWords('Lewisham', '2') === 'Want to live in Lewisham, 2 bed' && wantsWords(ANYWHERE, 'any') === 'Would go anywhere' && wantsWords('Herts', '1') === 'Want to live in Hertfordshire, studio or 1 bed');
const there = (wants: string, wantsSize: SizePick) => filtersFromParams(filtersToParams({ ...DEFAULT_FILTERS, wants, wantsSize }));
check('the link to them opens the same place and size', there('Hammersmith & Fulham', '2').wants === 'Hammersmith & Fulham' && there('Hammersmith & Fulham', '2').wantsSize === '2' && there(ANYWHERE, 'any').wants === ANYWHERE && filtersToParams({ ...DEFAULT_FILTERS, wantsSize: '2' }).toString() === '');
check('a place nobody has heard of is no filter', wantedPlace('Atlantis') === null && wantedPlace('any') === null);

// ── asking a provider for homes ──
const ask = askForHomes({ provider: { name: 'Example Homes', contact_first_name: 'First' }, size: '2', where: 'Croydon', myName: 'First Last' });
check('a provider is asked for a size and a place, and nothing about a client', ask.includes('Salam First, do you have any 2 bed homes in Croydon') && !/client|\{/i.test(ask), ask);
const older = { requestTemplates: { ...DEFAULT_SETTINGS.requestTemplates, viewing: 'My own words' } } as Record<string, unknown>;
delete (older.requestTemplates as Record<string, unknown>).homes;
check('wording saved before this one keeps its own, with the standard words for the new one', mergeSettings(older, {}).requestTemplates.viewing === 'My own words' && mergeSettings(older, {}).requestTemplates.homes === DEFAULT_SETTINGS.requestTemplates.homes);

// ── the drawing ──
const t0 = performance.now();
const drawn = penBoroughs();
thames();
for (const b of drawn) for (const l of [1, 2, 3, 4] as const) shading(b, l);
const took = performance.now() - t0;
check('all of it, every level of shading, is worked out in under 50 ms here (a slow phone is about four times slower)', took < 50, Math.round(took));
check('all 33 are drawn, each with its number inside it', drawn.length === 33 && drawn.every((b) => LONDON_BOROUGHS.has(b.name) && boroughUnder(b.x, b.y) === b.name), drawn.filter((b) => boroughUnder(b.x, b.y) !== b.name).map((b) => b.name));
// every corner two boroughs share moves to the same place in both, so no gap opens between them
const seen = new Map<string, Set<string>>();
for (const b of drawn) { const pts = b.d.match(/-?\d+\.\d -?\d+\.\d/g)!; b.rings.flat().forEach((p, i) => { const k = p.join(); seen.set(k, (seen.get(k) ?? new Set()).add(pts[i])); }); }
const shared = [...seen.values()];
check('shared corners move together', shared.every((s) => s.size === 1) && seen.size > 500, seen.size);
check('and only a little', drawn.every((b) => b.rings.flat().every((p) => { const [x, y] = wobble(p, 1.1); return Math.hypot(x - p[0], y - p[1]) < 1; })));
const gaps = ([1, 2, 3, 4] as const).map((l) => shading(drawn[7], l).reduce((n, s) => n + s.d.split('M').length - 1, 0));
check('closer strokes for more, and crossed for the most', gaps[0] < gaps[1] && gaps[1] < gaps[2] && gaps[2] < gaps[3] && shading(drawn[7], 3).length === 1 && shading(drawn[7], 4).length === 2, gaps);
check('a tap just outside London means the nearest borough, and one far off means none', boroughUnder(200, -6) !== null && boroughUnder(-9, 320) === null);
check('no label runs off the edge, however many homes', OUTSIDE.every((o) => { const b = labelBox(o, `${o} +128`); return b.x - b.w / 2 >= FRAME.x && b.x + b.w / 2 <= FRAME.x + FRAME.w; }));
const boxes = OUTSIDE.map((o) => ({ o, ...labelBox(o, `${o} 28`) }));
check('and no two labels touch', boxes.every((a, i) => boxes.slice(i + 1).every((b) => Math.abs(a.x - b.x) > (a.w + b.w) / 2 || Math.abs(a.y - b.y) > 22)));

// the Mailer's small map (mailer/LondonMap.tsx): who gets it is told apart by the strokes, never by the colour alone
const lean = (d: string) => { const n = d.match(/-?\d+\.\d/g)!.map(Number); return Math.sign((n[4] - n[0]) * (n[5] - n[1])); };
check('two kinds lean opposite ways, on the map and in its key', drawn.every((b) => lean(shading(b, 2)[0].d) === -lean(shading(b, 2, -1)[0].d)) && lean(patch(22, 16, 2)) === -lean(patch(22, 16, 2, -1)));
check('a council left out is crossed through its middle, not over half of London', drawn.every((b) => { const n = crossed(b).match(/-?\d+\.\d/g)!.map(Number); const xs = n.filter((_, i) => i % 2 === 0), ys = n.filter((_, i) => i % 2); return Math.max(...xs) - Math.min(...xs) < 34.1 && Math.max(...ys) - Math.min(...ys) < 34.1 && Math.min(...xs) < b.x && Math.max(...xs) > b.x && Math.min(...ys) < b.y && Math.max(...ys) > b.y; }));

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
