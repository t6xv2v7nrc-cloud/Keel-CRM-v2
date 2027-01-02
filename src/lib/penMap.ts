// The sums behind the drawn map on Properties (2 January 2027, his brief): where the homes are, where clients want to live,
// and where Keel is short. The map, the small table under it, the list of homes and the Pipeline list all ask this file, so a
// number and the list it opens can never disagree. How it is drawn is penDrawing.ts.
//
//   homes     Available, and not marked Not ready: what can be offered today. Under offer does not count
//   clients   everyone in Ready to match or Do today (buckets.ts) who is not already going for a home. Each counts in every
//             borough they named, else in their council's; someone who would go anywhere, or said nothing at all, is in a
//             line of their own. So the boroughs are never added up to a number of people
//   sizes     a room, a studio and a 1 bed are one size. Anything not known counts under Any size only, and the page says so
//   gap       homes less clients: a guide to where to ask for homes, not a promise that each home suits each client
//
// Pure: no React, no Supabase. Checked by scripts/test-pen-map.ts.

import { bucketsOf } from './buckets';
import type { BucketInput } from './buckets';
import { boroughOf, councilByName, countyOf, districtOfProperty } from './councilPlaces';
import { clientAreas } from './geo';
import { BOROUGHS, boroughFromDistrict, LONDON_BOROUGHS } from './london';
import { clientNeeds, typeOf } from './propertyMatch';
import type { Applicant, Property } from './types';

export type MapView = 'homes' | 'clients' | 'gaps';
export const MAP_VIEWS: ReadonlyArray<{ key: MapView; label: string }> = [{ key: 'homes', label: 'Homes' }, { key: 'clients', label: 'Clients' }, { key: 'gaps', label: 'Gaps' }];
export type Size = '1' | '2' | '3';
export type SizePick = 'any' | Size;
export const SIZES: ReadonlyArray<{ key: Size; label: string; short: string }> = [
  { key: '1', label: 'Studio or 1 bed', short: 'Studio or 1 bed' }, { key: '2', label: '2 bed', short: '2 bed' }, { key: '3', label: '3 bed or more', short: '3 bed +' },
];
export const isSize = (v: string | null | undefined): v is Size => v === '1' || v === '2' || v === '3';
export const sizeLabel = (s: SizePick) => SIZES.find((x) => x.key === s)?.label ?? 'Any size';

// ── Places: a borough, or a label round the edge ───────────────────

/** Round the edge of the drawing, for homes outside London. */
export const OUTSIDE = ['Herts', 'Essex', 'Kent', 'Surrey', 'Berks', 'Sussex', 'Further'] as const;
export type Outside = typeof OUTSIDE[number];
export const isOutside = (place: string | null | undefined): place is Outside => (OUTSIDE as readonly string[]).includes(place ?? '');
/** A borough's name, or what a label stands for: "Hertfordshire", "Further away". */
const FULL: Record<Outside, string> = { Herts: 'Hertfordshire', Essex: 'Essex', Kent: 'Kent', Surrey: 'Surrey', Berks: 'Berkshire', Sussex: 'Sussex', Further: 'Further away' };
export const placeName = (place: string) => (isOutside(place) ? FULL[place] : place);
/** "in Lewisham", "in Kent", "further away" */
export const inPlace = (place: string) => (place === 'Further' ? 'further away' : `in ${placeName(place)}`);

const outsideOf = (county: string): Outside => (/sussex/i.test(county) ? 'Sussex'
  : ({ Hertfordshire: 'Herts', Essex: 'Essex', Kent: 'Kent', Surrey: 'Surrey', Berkshire: 'Berks' } as Record<string, Outside>)[county] ?? 'Further');
/** The place a council or borough is counted under, by its name; null when it is nowhere Keel knows. */
function placeOfCouncil(name: string): string | null {
  if (LONDON_BOROUGHS.has(name)) return name;
  const county = councilByName(name)?.county;
  if (county) return outsideOf(county);
  return (BOROUGHS as readonly string[]).includes(name) ? 'Further' : null;
}
/** Postcodes that start like one of London's: one Keel has no borough for is not known, rather than further away. */
const LONDONS = /^(?:E|EC|N|NW|SE|SW|W|WC|BR|CR|DA|EN|HA|IG|KT|RM|SM|TN|TW|UB|WD)\d/;

/** Where a home goes on the map: its borough (`boroughOf`), its county's label (`countyOf`), or null when its area is not known. */
export function homePlace(p: Property): string | null {
  const b = boroughOf(p);
  const known = b ? placeOfCouncil(b) : null;
  if (known) return known;
  const county = countyOf(p);
  if (county) return outsideOf(county);
  const d = districtOfProperty(p);
  const london = boroughFromDistrict(d);
  if (london) return placeOfCouncil(london);
  return d && !LONDONS.test(d) ? 'Further' : null;
}

// ── Homes ───────────────────────────────────────────────────────────

/** A home the map counts: Available, and not marked Not ready. */
export const canOffer = (p: Pick<Property, 'status' | 'not_ready_at'>) => p.status === 'void' && !p.not_ready_at;

/** A home's size, or null when its type is not stated. */
export function homeSize(p: Property): Size | null {
  const t = typeOf(p);
  if (t === 'unknown') return null;
  return t === 'bed2' ? '2' : t === 'bed3' || t === 'bed4' ? '3' : '1';
}
export const ofSize = (s: Size | null, pick: SizePick) => pick === 'any' || s === pick;

/** The homes whose area is not known, as a place of their own. */
export const NOWHERE = 'nowhere';
/** The homes a place and a size open: exactly the ones its number counts. `place` null is every place. */
export const homesIn = (homes: Property[], place: string | null, size: SizePick): Property[] =>
  homes.filter((p) => canOffer(p) && ofSize(homeSize(p), size) && (place === null || (homePlace(p) ?? NOWHERE) === place));
/** What the list of homes says above them: "To offer in Lewisham, 2 bed". */
export const homesWords = (place: string, size: SizePick): string =>
  [place === NOWHERE ? 'To offer, area not known' : `To offer ${inPlace(place)}`, size === 'any' ? null : sizeLabel(size).toLowerCase()].filter(Boolean).join(', ');

// ── Clients ─────────────────────────────────────────────────────────

/** Everyone the map counts: in Ready to match or Do today, and not already going for a home. */
export function lookingNow(applicants: Applicant[], x: BucketInput): Applicant[] {
  const b = bucketsOf(applicants, x);
  return [...b.by.today, ...b.by.ready].filter((p) => !p.going).map((p) => p.applicant);
}

/** The bedrooms they are paid for (`paidRoomsOf`), as a size: one person or a couple is a studio or 1 bed. Null when nobody
 *  knows who is moving in. */
export function clientSize(a: Applicant): Size | null {
  const need = clientNeeds(a);
  if (need.paid) return need.paid.size === 2 ? '2' : '3';
  return need.household === 'single' || need.household === 'couple' ? '1' : null;
}

/** Where they count: every borough they named and every label outside London, else their council's; empty for someone who
 *  would go anywhere or said nothing. */
export function clientPlaces(a: Applicant): string[] {
  const areas = clientAreas(a);
  return [...new Set([...areas.boroughs.map(placeOfCouncil), ...areas.counties.map(outsideOf)].filter((x): x is string => !!x))];
}

/** The lines under the map, as places the Pipeline can be opened on: would go anywhere; only somewhere outside London. */
export const ANYWHERE = 'anywhere';
export const NOT_LONDON = 'outside';
/** Whether a client is among the people a number stands for. */
export function wantsPlace(a: Applicant, place: string): boolean {
  const places = clientPlaces(a);
  if (place === ANYWHERE) return places.length === 0;
  if (place === NOT_LONDON) return places.length > 0 && places.every(isOutside);
  return places.includes(place);
}
export const clientsIn = (looking: Applicant[], place: string | null, size: SizePick): Applicant[] =>
  looking.filter((a) => ofSize(clientSize(a), size) && (place === null || wantsPlace(a, place)));
/** What the Pipeline says above those people: "Want to live in Lewisham, 2 bed". */
export function wantsWords(place: string, size: SizePick): string {
  const where = place === ANYWHERE ? 'Would go anywhere' : place === NOT_LONDON ? 'Want to live outside London' : place === 'Further' ? 'Want to live further away' : `Want to live in ${placeName(place)}`;
  return size === 'any' ? where : `${where}, ${sizeLabel(size).toLowerCase()}`;
}
/** A place the address can ask for (?wants=Lewisham), or null. */
export const wantedPlace = (v: string | null): string | null => (v && (v === ANYWHERE || v === NOT_LONDON || isOutside(v) || LONDON_BOROUGHS.has(v)) ? v : null);

// ── The sums ────────────────────────────────────────────────────────

/** How many in one place: any size, and each size. Any is more than the three together when some have no size recorded. */
export interface Tally { any: number; 1: number; 2: number; 3: number }
const none = (): Tally => ({ any: 0, 1: 0, 2: 0, 3: 0 });
const count = (t: Tally, s: Size | null) => { t.any += 1; if (s) t[s] += 1; };

export interface MapSums {
  homes: Map<string, Tally>;
  clients: Map<string, Tally>;
  /** homes counted in all, and those whose area is not known */
  allHomes: Tally; nowhere: Tally;
  /** people counted, each once; those who would go anywhere; those who only want somewhere outside London */
  people: Tally; anywhere: Tally; outside: Tally;
}

/** Every number on the map, worked out once. `looking` is `lookingNow`. */
export function mapSums(homes: Property[], looking: Applicant[]): MapSums {
  const out: MapSums = { homes: new Map(), clients: new Map(), allHomes: none(), nowhere: none(), people: none(), anywhere: none(), outside: none() };
  const at = (m: Map<string, Tally>, place: string) => { let t = m.get(place); if (!t) { t = none(); m.set(place, t); } return t; };
  for (const p of homes) {
    if (!canOffer(p)) continue;
    const s = homeSize(p), place = homePlace(p);
    count(out.allHomes, s);
    count(place ? at(out.homes, place) : out.nowhere, s);
  }
  for (const a of looking) {
    const s = clientSize(a), places = clientPlaces(a);
    count(out.people, s);
    for (const place of places) count(at(out.clients, place), s);
    if (!places.length) count(out.anywhere, s);
    else if (places.every(isOutside)) count(out.outside, s);
  }
  return out;
}

export const homesAt = (m: MapSums, place: string, size: SizePick): number => m.homes.get(place)?.[size] ?? 0;
export const clientsAt = (m: MapSums, place: string, size: SizePick): number => m.clients.get(place)?.[size] ?? 0;
/** The number on a place: how many homes, how many clients, or homes less clients. */
export function valueAt(m: MapSums, view: MapView, place: string, size: SizePick): number {
  const h = homesAt(m, place, size), c = clientsAt(m, place, size);
  return view === 'homes' ? h : view === 'clients' ? c : h - c;
}

/** Four levels of shading: 1 to 2, 3 to 4, 5 to 6, 7 or more. None for nothing. */
export const levelOf = (n: number): 0 | 1 | 2 | 3 | 4 => { const v = Math.abs(n); return v === 0 ? 0 : v <= 2 ? 1 : v <= 4 ? 2 : v <= 6 ? 3 : 4; };

/** Homes inside London and outside it, for the sentence. */
export function homesSplit(m: MapSums, size: SizePick): { london: number; outside: number; nowhere: number } {
  let london = 0, outside = 0;
  for (const [place, t] of m.homes) { if (isOutside(place)) outside += t[size]; else london += t[size]; }
  return { london, outside, nowhere: m.nowhere[size] };
}

// ── Words ───────────────────────────────────────────────────────────

export const homesWord = (n: number) => `${n} ${n === 1 ? 'home' : 'homes'}`;
export const clientsWord = (n: number) => `${n} ${n === 1 ? 'client' : 'clients'}`;
/** "3 spare", "2 short", "even": never "needed", as a home there may not suit who is looking. */
export const gapWord = (gap: number) => (gap === 0 ? 'even' : gap > 0 ? `${gap} spare` : `${-gap} short`);
/** As it is written on the map: "9", "+3", "−2" (a true minus, as wide as the plus). */
export const shownValue = (view: MapView, n: number) => (view !== 'gaps' || n === 0 ? String(n) : n > 0 ? `+${n}` : `−${-n}`);
/** What a place is read out as: "Lewisham, 9 homes", "Hertfordshire, outside London, 9 homes". */
export const spoken = (view: MapView, place: string, n: number) =>
  [placeName(place), isOutside(place) ? 'outside London' : null, view === 'homes' ? homesWord(n) : view === 'clients' ? clientsWord(n) : gapWord(n)].filter(Boolean).join(', ');

/** "9 homes", "9 studios or 1 beds", "1 home with 2 beds" */
const sizedHomes = (n: number, size: SizePick) => (size === 'any' ? homesWord(n) : size === '1' ? `${n} ${n === 1 ? 'studio or 1 bed' : 'studios or 1 beds'}` : `${homesWord(n)} with ${size === '2' ? '2 beds' : '3 beds or more'}`);

/** The one plain sentence above the map. */
export function sentence(m: MapSums, view: MapView, size: SizePick): string {
  if (view === 'homes') {
    const { london, outside, nowhere } = homesSplit(m, size);
    if (london + outside + nowhere === 0) return size === 'any' ? 'No homes to offer just now.' : 'No homes that size to offer just now.';
    return `${sizedHomes(london, size)} in London and ${outside} outside. More shading means more homes.`;
  }
  if (view === 'clients') return 'Where clients want to live. Someone who named three boroughs is in all three.';
  return `Red: more clients than homes. Green: homes to spare.${size === 'any' ? ' Pick a size to compare like with like.' : ''}`;
}

/** What is not on the map, in lines under it. Each says who or what it is about, so its button opens the right list. */
export interface MapLine { key: 'nowhere' | 'homesNoSize' | 'anywhere' | 'outside' | 'clientsNoSize'; words: string; button: string | null }
export function linesUnder(m: MapSums, view: MapView, size: SizePick): MapLine[] {
  const out: MapLine[] = [];
  const noSize = (t: Tally) => t.any - t[1] - t[2] - t[3];
  const is = (n: number, one: string, many: string) => (n === 1 ? one : many);
  if (view !== 'clients') {
    const lost = m.nowhere[size], unsized = noSize(m.allHomes);
    if (lost) out.push({ key: 'nowhere', words: `${homesWord(lost)} ${is(lost, 'is', 'are')} not on the map, as ${is(lost, 'its', 'their')} area is not known.`, button: is(lost, 'See it', 'See them') });
    if (unsized) out.push({ key: 'homesNoSize', words: `${homesWord(unsized)} ${is(unsized, 'has', 'have')} no size recorded, so ${is(unsized, 'it counts', 'they count')} under Any size only.`, button: null });
  }
  if (view !== 'homes') {
    const any = m.anywhere[size], out2 = m.outside[size], unsized = noSize(m.people);
    if (any) out.push({ key: 'anywhere', words: `${any} more ${is(any, 'client', 'clients')} would go anywhere in London, so ${is(any, 'is', 'are')} not in any borough.`, button: 'See them' });
    if (out2) out.push({ key: 'outside', words: `${clientsWord(out2)} only ${is(out2, 'wants', 'want')} somewhere outside London.`, button: 'See them' });
    if (unsized) out.push({ key: 'clientsNoSize', words: `For ${clientsWord(unsized)} we do not know who is moving in, so they count under Any size only.`, button: null });
  }
  return out;
}

export const TOP_HEADING: Record<MapView, string> = { homes: 'Most homes', clients: 'Most wanted', gaps: 'Ask providers for these first' };
/** With nothing tapped: the five boroughs with the most homes, the most clients, or the furthest short. */
export function topFive(m: MapSums, view: MapView, size: SizePick): Array<{ place: string; n: number }> {
  const all = [...LONDON_BOROUGHS].map((place) => ({ place, n: valueAt(m, view, place, size) }));
  return all.filter((x) => (view === 'gaps' ? x.n < 0 : x.n > 0)).sort((a, b) => Math.abs(b.n) - Math.abs(a.n) || a.place.localeCompare(b.place)).slice(0, 5);
}

/** The small table for a place: each size with anything in it, and a last row for those with no size recorded, so that it
 *  always adds up to the numbers above it. With a size picked, only that one. */
export function tableFor(m: MapSums, place: string, size: SizePick): Array<{ size: Size | 'unknown'; label: string; homes: number; clients: number; gap: number | null }> {
  const rows = SIZES.filter((s) => size === 'any' || s.key === size).map((s) => {
    const homes = homesAt(m, place, s.key), clients = clientsAt(m, place, s.key);
    return { size: s.key as Size | 'unknown', label: s.label, homes, clients, gap: (homes - clients) as number | null };
  }).filter((r) => r.homes || r.clients || size !== 'any');
  if (size !== 'any') return rows;
  const rest = (of: typeof homesAt) => of(m, place, 'any') - SIZES.reduce((n, s) => n + of(m, place, s.key), 0);
  const homes = rest(homesAt), clients = rest(clientsAt);
  // a home of no known size against a client of no known size says nothing, so that row has no gap
  return homes || clients ? [...rows, { size: 'unknown', label: 'Size not known', homes, clients, gap: null }] : rows;
}
