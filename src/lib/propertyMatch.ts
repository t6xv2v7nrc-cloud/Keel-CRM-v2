// Matches available properties to active clients.
//
// Each client is scored on area (did they ask for this place / borough /
// postcode, or are they registered with that council), size (does it fit the
// household), rent (within budget, or LHA rent for someone on benefits) and
// priority (tier, urgency). Hard mismatches (a room for a family, a flat far
// too small) are left out entirely. The net is deliberately wide: the borough
// next door to an ask, next door to their council, or a client who never said
// where they want to live all count, ranked below a direct fit. Every match
// carries plain-English reasons and cautions so the decision stays with you.
//
// House rule (Settings): anything over the premium rent (standard £1,300 pcm)
// is always offered to clients on PIP (alone or with UC / LCWRA) or in
// full-time work, whatever their stated budget or area, unless the property
// physically cannot work for them.
//
// House rule (Settings): a client on UC alone (no PIP or LCWRA, not working)
// can afford at most the UC-only limit (standard £1,100 pcm), whatever budget
// they gave. Anything dearer is not a match for them at all.

import type { Applicant } from './types';
import { benefitsOf, effectiveTier, householdOf, isIced, isUrgent, isWorking } from './search';
import type { HouseholdKey } from './search';
import { tierCount, tierLabel, URGENCY_LABEL } from './tiering';
import { activeSettings } from './settings';
import { clientLhaSize, lhaCheck, rateFor, sizeWords } from './lha';
import { readHouseholdText } from './readNotes';
import {
  areNeighbours, areasIn, boroughFromDistrict, boroughOfArea, boroughsIn, canonicalBorough, CENTRAL_DISTRICTS, districtOf, districtsIn, districtsOfArea,
  boroughsOfRegion, placesInCouncilBox, placesSaid, regionsIn, titleCase,
} from './london';
import { poundsRounded } from './format';

export interface PropertyLike {
  address_line: string;
  postcode: string | null;
  area: string | null;
  borough: string | null;
  property_type: string | null;
  bedrooms: number | null;
  rent_pcm: number | null;
  rent_text: string | null;
  furnished: string | null;
  notes: string | null;
  lha_area?: string | null;
  /** 0019: 0 is the ground floor, below 0 a basement; and whether there is a lift */
  floor?: number | null;
  lift?: boolean | null;
}

export type Strength = 'strong' | 'good' | 'possible';

export interface Match {
  applicant: Applicant;
  score: number;
  strength: Strength;
  reasons: string[];
  cautions: string[];
}

const MATCHABLE_STAGES = new Set(['lead', 'referred', 'viewing', 'offer']);
const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
const n = (s: string) => NUM[s.toLowerCase()] ?? Number(s);
const money = poundsRounded;

// ── What a client needs ────────────────────────────────────────────

/** The bedrooms a family's LHA pays for, by the bedroom standard: one for the adult or couple, one for each other adult,
 *  and the children two to a room at the least, one each at the most. What they asked for (recorded, else read) is
 *  believed within that, so a couple with three boys who asked for a 2 bed is still paid the 3 bed rate, and a parent
 *  with one child who asked for a 3 bed is paid the 2 bed rate. LHA stops at 4 bedrooms. */
export interface PaidRooms {
  size: 2 | 3 | 4;
  /** fewest and most bedrooms the household can be paid for */
  min: number;
  max: number;
  /** the bedrooms they asked for, when they did */
  asked: number | null;
  adults: number;
  children: number;
  /** false when the number of children is assumed (a family with none recorded or read is taken to have one) */
  childrenKnown: boolean;
}

export function paidRoomsOf(adults: number, children: number, asked: number | null, childrenKnown = true): PaidRooms {
  const grown = Math.max(1, adults);
  const kids = Math.max(1, children);
  const min = Math.min(4, Math.max(2, 1 + Math.max(0, grown - 2) + Math.ceil(kids / 2)));
  // with the children not known, what they asked for is believed up to the LHA's 4
  const max = childrenKnown ? Math.min(4, Math.max(min, grown + kids)) : 4;
  const size = Math.min(max, Math.max(min, asked ?? min)) as 2 | 3 | 4;
  return { size, min, max, asked, adults: grown, children: kids, childrenKnown };
}

/** "2 adults and 3 children", "1 adult and a child" */
export function peopleWords(p: Pick<PaidRooms, 'adults' | 'children' | 'childrenKnown'>): string {
  const adults = `${p.adults} ${p.adults === 1 ? 'adult' : 'adults'}`;
  if (!p.childrenKnown) return `${adults} and their children`;
  return `${adults} and ${p.children === 1 ? 'a child' : `${p.children} children`}`;
}

// "no studios", "I don't want a studio", "not a room or studio", "at least a 1 bed", "1 bed minimum"
const NO_STUDIO = /\b(?:no|not|never|avoid|don['’]?t\s+want|do\s+not\s+want|(?:can['’]?t|cannot)\s+(?:live\s+in|do|take))\s+(?:(?:an?|any|another|the|more|hmos?|en-?suite|rooms?|bedsits?|shared|or|and)[\s,]+){0,4}studios?\b|\b(?:at\s+least|minimum(?:\s+of)?)\s+(?:an?\s+)?(?:1|one)\s*-?\s*bed|\b(?:1|one)\s*-?\s*bed(?:room)?s?\s+(?:flat\s+)?(?:minimum|only)\b/i;

interface Needs {
  wantedAreas: string[];
  wantedDistricts: string[];
  wantedBoroughs: Map<string, { why: string; ask: string }>; // borough → why it counts, and what they asked for
  askNames: string[]; // every place they named, for "Wants X or Y, this is Z"
  councilBorough: string | null;
  /** some of the places they want were written in the council box */
  boxed: boolean;
  flexible: boolean;
  strictArea: boolean; // "Harrow only", "nowhere else": no next-door suggestions
  openToOthers: boolean; // "I don't mind if it is further north": other areas are a caution, not a no
  /** in temporary accommodation or homeless tonight (refinement item 2): places outside their areas are shown too, as
   *  possible, unless they said nowhere else ("Harrow only") */
  outOfArea: 'temporary accommodation' | 'homeless tonight' | null;
  selfContained: boolean; // asked for nothing shared: no rooms, en-suites, HMOs or house shares
  premiumOk: string | null; // why they can take a property over the premium rent: "PIP", "full-time"...
  rentCap: number | null; // on UC alone: the most they can afford, or null if the limit does not apply
  /** on UC alone with the limit following their LHA (Team settings): rentCap is then only for properties whose LHA area
   *  is not known; matchRules holds the rest to their LHA */
  capFollowsLha: boolean;
  beds: BedsAsk | null;
  household: HouseholdKey | null;
  children: number;
  /** for a family, the bedrooms their LHA pays for (`paidRoomsOf`); null for anyone else */
  paid: PaidRooms | null;
  needsStepFree: boolean;
  /** said no to a studio ("no studios", "at least a 1 bed"): then it is not offered beside the 1 beds */
  noStudio: boolean;
  furnished: 'yes' | 'no' | null;
  budget: number | null;
  /** the rent they can reach over their LHA: their budget, when they have more than UC to pay it with (`budgetReach`) */
  budgetReach: number | null;
  onBenefits: boolean;
}

/** Why a client is always offered premium properties, per Settings, or null. */
function premiumReason(a: Applicant): string | null {
  const f = activeSettings().premiumFor;
  const has = (k: string) => benefitsOf(a).some((b) => b.key === k);
  if (f.pip && has('pip')) return 'PIP';
  if (f.lcwra && has('lcwra')) return 'LCWRA';
  if (f.fullTime && a.work_status === 'full_time') return 'full-time';
  if (f.partTime && a.work_status === 'part_time') return 'part-time';
  return null;
}

/** The most a client can afford if they are on UC alone (no PIP or LCWRA, not working), per Settings; otherwise null. */
function ucOnlyCap(a: Applicant): number | null {
  const cap = activeSettings().ucOnlyRentCap;
  if (!cap) return null;
  const has = (k: string) => benefitsOf(a).some((b) => b.key === k);
  if (!has('uc') || has('pip') || has('lcwra')) return null;
  if (isWorking(a)) return null;
  return cap;
}

/** The most a client's rent can be once the benefit cap applies, by who is moving in (Team settings `cappedRent`); null
 *  when no limit is set. `capFitOf` in matchRules holds homes to it. */
export function cappedRentFor(household: HouseholdKey | null): number | null {
  const c = activeSettings().cappedRent;
  return (household === 'couple' || household === 'family' ? c.family : c.single) || null;
}

/** The rent a client can go up to over their LHA, from the budget they gave: only with money besides UC (PIP, LCWRA or
 *  work), only while no top-up is recorded (that is the exact answer), and only with the switch on in Team settings. */
function budgetReach(a: Applicant): number | null {
  if (!activeSettings().budgetOverLha || !a.budget_pcm || a.max_top_up != null) return null;
  const has = (k: string) => benefitsOf(a).some((b) => b.key === k);
  return has('pip') || has('lcwra') || isWorking(a) ? a.budget_pcm : null;
}

// "ground floor", "stairs are a difficulty for me", "struggles with stairs"
const STEP_FREE = /\b(?:ground\s+floor|wheelchair|step[- ]?free|no\s+stairs|(?:can'?t|cannot|unable\s+to)\s+(?:do|manage|climb|use)\s+(?:the\s+)?stairs|mobility|(?:struggl\w+|difficult\w*|trouble|problems?|issues?)\s+(?:with|climbing|using|on)\s+(?:the\s+)?stairs|stairs\s+(?:are|is)\s+(?:a\s+|an\s+|very\s+|really\s+)?(?:difficult\w*|hard|problem|issue|struggle))\b/i;

// ── Shared accommodation ───────────────────────────────────────────
// Some clients want nothing shared: no rooms, no en-suites (a room with its own
// bathroom still shares a kitchen), no HMOs or house shares. Plain studios and
// flats are fine. The client page's switch writes "Self-contained only" into
// their must-haves; the same words in their own notes count too.

export const SELF_CONTAINED_ONLY = 'Self-contained only';
const ASKS_SELF_CONTAINED = /\bself[- ]?contained\b|\bown\s+(?:kitchen|bathroom|front\s+door)\b|\b(?:no|not|nothing|never|without|don'?t\s+want(?:\s+(?:a|an|to))?)\s+(?:a\s+|an\s+)?(?:shared?|sharing|house\s*share|flat\s*share|hmo|en[- ]?suites?)\b/i;

/** Whether a client asked for nothing shared, and where: their must-haves (the switch), or their own words. */
export function selfContainedFrom(a: Pick<Applicant, 'notes' | 'requirements'>): 'must-haves' | 'notes' | null {
  if (a.requirements && ASKS_SELF_CONTAINED.test(a.requirements)) return 'must-haves';
  if (a.notes && ASKS_SELF_CONTAINED.test(a.notes)) return 'notes';
  return null;
}

/** Must-haves with "Self-contained only" added, or with every self-contained phrase taken out. */
export function withSelfContained(requirements: string | null, on: boolean): string | null {
  const parts = (requirements ?? '').split(/\s*[;,]\s*|\n+/).map((x) => x.trim()).filter(Boolean);
  const rest = parts.filter((x) => !ASKS_SELF_CONTAINED.test(x));
  const next = on ? [SELF_CONTAINED_ONLY, ...rest] : rest;
  return next.length ? next.join(', ') : null;
}

// ── Bedrooms they asked for ────────────────────────────────────────
// "2/3 bed", "2 or 3 bedroom", "1 bed, 2 bed" (every size they name: the smallest to the biggest), "studio or 1 bed",
// and "preferably a 2 bed" (the size they would most like, inside that range). Where they live now is not an ask:
// "currently in a 1 bed with 3 kids" says nothing about what they want.

export interface BedsAsk { min: number; max: number; asked: boolean; preferred?: number }

const BED_N = '(\\d|one|two|three|four|five)';
const BED_WORD = '\\s*[- ]?\\s*bed(?:room)?s?\\b';
const BED_RANGE = new RegExp(`\\b${BED_N}\\s*(?:-|–|to|or|\\/)\\s*${BED_N}${BED_WORD}`, 'gi');
const BED_ONE = new RegExp(`\\b${BED_N}${BED_WORD}`, 'gi');
const STUDIO_OR = [
  /\b(?:studio|bedsit)\s*(?:or|\/|to|-)\s*(?:an?\s+)?(\d|one|two)\s*[- ]?\s*bed/gi,
  /\b(\d|one|two)\s*[- ]?\s*bed(?:room)?(?:\s+(?:flat|place))?\s*(?:or|\/)\s*(?:an?\s+)?(?:studio|bedsit)\b/gi,
];
const PREFERRED = new RegExp(`\\b(?:preferably|ideally|prefer(?:ably|red)?|would\\s+prefer|rather)\\s+(?:a\\s+|an\\s+)?${BED_N}${BED_WORD}|\\b${BED_N}${BED_WORD}\\s*(?:\\(|,)?\\s*(?:preferably|ideally|preferred)\\b`, 'i');
// where they live now: "currently in a 1 bed", "we live in a 2 bedroom flat", "overcrowded in a one bed"
const NOW_IN = /\b(?:currently|live|living|lives|staying|stay|overcrowded|sharing|share|from)\b[^.\n]{0,20}$/i;
const NOT_WANTED = /\b(?:no|not|never|without|don'?t\s+want|doesn'?t\s+want)\s+(?:an?\s+)?$/i;
const skip = (text: string, at: number) => NOW_IN.test(text.slice(Math.max(0, at - 30), at)) || NOT_WANTED.test(text.slice(Math.max(0, at - 20), at));

export function readBeds(text: string): BedsAsk | null {
  const found: Array<{ at: number; end: number; min: number; max: number }> = [];
  const taken = (at: number, end: number) => found.some((f) => at < f.end && f.at < end);
  const add = (m: RegExpMatchArray, min: number, max: number) => {
    const at = m.index ?? 0;
    if (taken(at, at + m[0].length) || skip(text, at)) return;
    found.push({ at, end: at + m[0].length, min: Math.min(min, max), max: Math.max(min, max) });
  };
  for (const re of STUDIO_OR) for (const m of text.matchAll(re)) add(m, 0, n(m[1]));
  for (const m of text.matchAll(BED_RANGE)) add(m, n(m[1]), n(m[2]));
  for (const m of text.matchAll(BED_ONE)) add(m, n(m[1]), n(m[1]));
  // a studio named on its own: "studio or HMO room", "studio, 1 bed or 2 bed"
  const studio = [...text.matchAll(/\b(?:studio|bedsit)s?\b/gi)].find((m) => !taken(m.index ?? 0, (m.index ?? 0) + m[0].length) && !skip(text, m.index ?? 0));
  if (!found.length) return studio ? { min: 0, max: 1, asked: true } : null;
  if (studio) found.push({ at: studio.index ?? 0, end: (studio.index ?? 0) + studio[0].length, min: 0, max: 0 });
  const min = Math.min(...found.map((f) => f.min));
  const max = Math.max(...found.map((f) => f.max));
  const pref = PREFERRED.exec(text);
  const preferred = pref ? n(pref[1] ?? pref[2]) : undefined;
  return { min, max, asked: true, ...(preferred !== undefined && preferred >= min && preferred <= max ? { preferred } : {}) };
}

// worked out once per client (and again when settings change): reading their notes is the slow part of matching
const needsCache = new WeakMap<Applicant, { settings: unknown; needs: Needs }>();

export function clientNeeds(a: Applicant): Needs {
  const settings = activeSettings();
  const hit = needsCache.get(a);
  if (hit && hit.settings === settings) return hit.needs;
  const needs = readNeeds(a);
  needsCache.set(a, { settings, needs });
  return needs;
}

function readNeeds(a: Applicant): Needs {
  const text = [a.notes, a.requirements, a.postcode_area].filter(Boolean).join(' \n ');
  // where: their own words, and the council box when it lists more than their council ("Harrow, Ealing, Greenford")
  const box = placesInCouncilBox(a.council || a.referring_borough);
  const places = box ? `${text} \n ${box}` : text;
  // who is moving in: as recorded, else as their own words say ("3 kids", "me and my partner")
  const read = readHouseholdText([a.notes, a.requirements].filter(Boolean).join('\n'));
  const household = householdOf(a) ?? read?.type ?? null;
  const readKids = household === 'family' && read?.type === 'family' ? read.children ?? 0 : 0;
  const children = (a.children ?? 0) > 0 ? a.children! : readKids > 0 ? readKids : household === 'family' ? 1 : 0;

  const wantedAreas = areasIn(places);
  // the postcode area they want (0023): districts ("HA1") or whole postcode areas ("HA", "UB")
  const areaCodes = (a.postcode_area ?? '').split(/[\s,;/]+/).flatMap(districtsOfArea);
  const wantedDistricts = [...new Set([...districtsIn(places), ...areaCodes])];
  const wantedBoroughs: Needs['wantedBoroughs'] = new Map();
  const want = (b: string | null, why: string, ask: string) => { if (b && !wantedBoroughs.has(b)) wantedBoroughs.set(b, { why, ask }); };
  for (const area of wantedAreas) {
    const b = boroughOfArea(area);
    want(b, `Asked for ${titleCase(area)}, same borough (${b})`, `Asked for ${titleCase(area)} (${b})`);
  }
  for (const d of wantedDistricts) {
    const b = boroughFromDistrict(d);
    want(b, `Asked for ${d}, same borough (${b})`, `Asked for ${d} (${b})`);
  }
  const askedBoroughs = boroughsIn(places);
  for (const b of askedBoroughs) want(b, `Asked for ${b}`, `Asked for ${b}`);
  const escape = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const strictArea = /\b(nowhere\s+else|must\s+be\s+in)\b/i.test(text)
    || [...wantedAreas, ...wantedDistricts, ...askedBoroughs].some((name) =>
      new RegExp(`\\b${escape(name)}\\s+only\\b|\\bonly\\s+(?:in\\s+|around\\s+)?${escape(name)}\\b`, 'i').test(text));
  const regions = regionsIn(places);
  for (const r of regions) {
    const label = `Wants ${titleCase(r)}`;
    for (const b of boroughsOfRegion(r)) want(b, label, label);
  }
  const askNames = [...new Map(
    [...wantedAreas.map(titleCase), ...wantedDistricts, ...askedBoroughs, ...regions.map(titleCase)].map((x) => [x.toLowerCase(), x]),
  ).values()];
  const selfContained = ASKS_SELF_CONTAINED.test(text);

  // Bedrooms: what was recorded (0028), else what they asked for, else what the household needs
  let beds: Needs['beds'] = readBeds(text);
  const typed = a.bedrooms_needed;
  if (typed != null && typed >= 0) {
    // a typed number wins; a range read from their words is kept when it starts there ("2/3 bed", recorded 2)
    beds = beds && typed >= beds.min && typed <= beds.max ? { ...beds, min: typed } : { min: typed, max: typed, asked: true };
  } else if (beds) {
    // asked for
  } else if (household === 'family' || children > 0) {
    // what can work for them: children sharing, one bedroom fewer than their LHA pays for at the most (a couple with
    // three children in a 2 bed is offered, with a check that they are happy to share)
    const min = Math.max(2, 1 + Math.floor(children / 2));
    beds = { min, max: children >= 2 ? min + 1 : min, asked: false };
  } else if (household === 'single' || household === 'couple') beds = { min: 0, max: 1, asked: false };
  else if (selfContained) beds = { min: 0, max: 1, asked: true }; // "a self-contained unit", household not recorded
  // a family: the bedrooms their LHA pays for, what they asked believed within it
  const family = household === 'family' || children > 0;
  const paid = family
    ? paidRoomsOf(adultsOf(a, read), children, beds?.asked ? beds.min : null, (a.children ?? 0) > 0 || readKids > 0)
    : null;

  return {
    wantedAreas,
    wantedDistricts,
    wantedBoroughs,
    askNames,
    councilBorough: canonicalBorough(placesSaid(a.council || a.referring_borough)),
    boxed: box !== null,
    strictArea,
    openToOthers: /\b(?:don'?t|do\s+not|wouldn'?t|would\s+not)\s+mind\b|\bopen\s+to\b|\bnot\s+fussy\b/i.test(text)
      || /\b(?:other|different|any)\s+(?:borough|area|council)s?\b/i.test(box ?? ''),
    outOfArea: strictArea ? null : outOfAreaOf(a),
    selfContained,
    premiumOk: premiumReason(a),
    rentCap: ucOnlyCap(a),
    capFollowsLha: ucOnlyCap(a) !== null && activeSettings().ucOnlyCapFollowsLha,
    flexible: /\b(anywhere|any\s+area|anywhere\s+in\s+london|flexible\s+on\s+area|open\s+to\s+(?:any|all|other)\s+areas?)\b/i.test(text)
      || /^any\s*where\W*$/i.test(box ?? ''),
    beds,
    household,
    children,
    paid,
    needsStepFree: STEP_FREE.test(text),
    noStudio: NO_STUDIO.test(text),
    furnished: /\bunfurnished\b/i.test(text) ? 'no' : /\bfurnished\b/i.test(text) ? 'yes' : null,
    budget: a.budget_pcm ?? null,
    budgetReach: budgetReach(a),
    onBenefits: benefitsOf(a).some((b) => b.key === 'uc' || b.key === 'hb'),
  };
}

/** Adults moving in: the record's 1 is only the standard, so it counts when more than 1; else their own words. */
function adultsOf(a: Applicant, read: ReturnType<typeof readHouseholdText>): number {
  if ((a.adults ?? 0) > 1) return a.adults!;
  return Math.max(1, read?.adults ?? a.adults ?? 1);
}

/** In temporary accommodation or homeless tonight: urgency says so, or their situation is temporary or emergency
 *  accommodation. Councils often place them out of borough, so they are not held to their areas. */
export function outOfAreaOf(a: Pick<Applicant, 'urgency' | 'housing_situation'>): Needs['outOfArea'] {
  if (a.urgency === 'homeless_tonight') return 'homeless tonight';
  if (a.urgency === 'temp_accommodation' || /\b(?:temporary|emergency)\s+accommodation\b|\btemp\s+accommodation\b/i.test(a.housing_situation ?? '')) return 'temporary accommodation';
  return null;
}

// ── What a property offers ─────────────────────────────────────────

type Kind = 'room' | 'studio' | 'flat' | 'unknown';

// worked out once per property
const factsCache = new WeakMap<PropertyLike, ReturnType<typeof readFacts>>();
function propertyFacts(p: PropertyLike) {
  let f = factsCache.get(p);
  if (!f) { f = readFacts(p); factsCache.set(p, f); }
  return f;
}

function readFacts(p: PropertyLike) {
  const type = (p.property_type ?? '').replace(/_/g, ' '); // "hmo_room" is an HMO room
  // an HMO studio is a studio, not a room
  const kind: Kind = /\b(studio|bedsit)\b/i.test(type) ? 'studio'
    : /\b(room|hmo)\b/i.test(type) && !/bed/i.test(type) ? 'room'
    : p.bedrooms != null || /bed/i.test(type) ? 'flat' : 'unknown';
  const beds = kind === 'room' || kind === 'studio' ? 0 : p.bedrooms;
  const district = districtOf(p.postcode ?? '') ?? districtOf(p.address_line);
  const borough = canonicalBorough(p.borough) ?? boroughFromDistrict(district);
  const areas = new Set([
    ...areasIn(p.area),
    // a known place in the address counts only if it is in the same borough ("Harrow Road, W9" is not Harrow)
    ...areasIn(p.address_line).filter((x) => boroughOfArea(x) === borough),
  ]);
  const text = `${type} ${p.notes ?? ''}`;
  // shared: a room (en-suite or not), or a studio-sized place that says en-suite, HMO room or shared
  // (a 2 bed flat with an en-suite bathroom is not shared; an HMO studio is a studio)
  const small = kind === 'room' || kind === 'studio' || beds === 0 || beds == null;
  const shared = kind === 'room'
    || /\bhmo\s+rooms?\b|\bshared\s+(?:house|flat|kitchen|bathroom|facilities|accommodation)\b|\b(?:house|flat)\s*share\b|\broom\s+in\s+a\b/i.test(text)
    || (small && /\ben[- ]?suite\b/i.test(text));
  return {
    kind, beds, district, borough, areas, shared,
    floor: floorOf(p), lift: p.lift ?? null, access: readAccess(p),
    furnished: p.furnished ? !/^unfurnished$/i.test(p.furnished) : null,
    lha: /lha/i.test(p.rent_text ?? ''),
  };
}

/** What kind of place a property is, for the rules: a room, a studio or a flat, its bedrooms, and whether anything is
 *  shared (a room, an HMO room, a shared kitchen or bathroom) or it is an en-suite room. */
export function placeFacts(p: PropertyLike) {
  const f = propertyFacts(p);
  const ensuite = f.shared && /\ben[- ]?suite\b/i.test(`${p.property_type ?? ''} ${p.notes ?? ''}`);
  return { kind: f.kind, beds: f.beds, shared: f.shared, ensuite };
}

/** The types the Properties page filters by, smallest first. */
export const PROPERTY_TYPES = [
  { key: 'room', label: 'Room' },
  { key: 'ensuite_studio', label: 'En-suite studio' },
  { key: 'studio', label: 'Studio' },
  { key: 'bed1', label: '1 bed' },
  { key: 'bed2', label: '2 bed' },
  { key: 'bed3', label: '3 bed' },
  { key: 'bed4', label: '4 bed or more' },
  { key: 'unknown', label: 'Not stated' },
] as const;
export type PropertyTypeKey = typeof PROPERTY_TYPES[number]['key'];

/** Which of those a property is: a room (any room, an HMO room set by hand), an en-suite studio, a studio (a bedsit, or
 *  0 bedrooms), its bedrooms, else not stated. */
export function typeOf(p: PropertyLike & { accommodation_type?: string | null }): PropertyTypeKey {
  if (p.accommodation_type === 'hmo_room') return 'room';
  const f = propertyFacts(p);
  if (f.kind === 'room') return 'room';
  if (f.kind === 'studio' || f.beds === 0) {
    return /\ben[- ]?suite\b/i.test((p.property_type ?? '').replace(/_/g, ' ')) ? 'ensuite_studio' : 'studio';
  }
  if (f.beds == null || f.beds < 0) return 'unknown';
  return f.beds >= 4 ? 'bed4' : (`bed${f.beds}` as PropertyTypeKey);
}

const FLOOR_NAMES: Record<string, number> = { basement: -1, 'lower ground': -1, ground: 0, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, top: 3 };
const FLOOR_SAID = /\b(?:(lower\s+ground|ground|first|second|third|fourth|fifth|sixth|top)|(\d{1,2})(?:st|nd|rd|th))\s+floor\b/gi;
// the floor of something else: "communal kitchen on the ground floor", "not Flat 6 (ground floor)", "not ground floor"
const NOT_ITS_FLOOR = /\b(?:kitchen|bathroom|lounge|living\s+room|laundry|garden|office|entrance)\b[^.;,\n]*$|\b(?:not?|nor)\b[^.;,\n]{0,20}$/i;

/** The floor a place is on: as recorded, else the first its type, address or notes give for it ("2nd floor", "ground
 *  floor"), never the floor of a shared kitchen or of another flat. Null when nobody has said. */
export function floorOf(p: PropertyLike): number | null {
  if (p.floor != null) return p.floor;
  for (const text of [p.property_type, p.address_line, p.notes]) {
    if (!text || !/floor/i.test(text)) continue;
    for (const m of text.matchAll(FLOOR_SAID)) {
      if (NOT_ITS_FLOOR.test(text.slice(Math.max(0, (m.index ?? 0) - 60), m.index))) continue;
      return m[2] ? Number(m[2]) : FLOOR_NAMES[m[1].toLowerCase().replace(/\s+/g, ' ')] ?? null;
    }
  }
  return null;
}

/** Whether someone who cannot do stairs can get in: the ground floor or a lift (recorded, or said in its notes), stairs
 *  (an upper floor or basement with no lift recorded), or not known (nobody has said which floor). "No lift" in the notes
 *  is not a lift, nor is "ask if there is a lift". */
export const accessOf = (p: PropertyLike): 'step_free' | 'stairs' | 'unknown' => propertyFacts(p).access;
function readAccess(p: PropertyLike): 'step_free' | 'stairs' | 'unknown' {
  const text = `${p.property_type ?? ''} ${p.notes ?? ''}`;
  const floor = floorOf(p);
  if (floor === 0 || p.lift === true) return 'step_free';
  if (/\b(?:step[- ]?free|level\s+access|bungalow|wheelchair\s+accessible)\b/i.test(text)) return 'step_free';
  if (p.lift !== false && /\blift\b/i.test(text) && !/\b(?:no|without\s+a?|confirm|check|ask|if)\b[^.;,\n]{0,24}\blift\b|\blift\s*(?:\?|tbc|not\s+known)/i.test(text)) return 'step_free';
  return floor !== null ? 'stairs' : 'unknown';
}

const householdWords = (x: Needs) =>
  x.household === 'family' || x.children > 0 ? `family with ${x.children} ${x.children === 1 ? 'child' : 'children'}`
  : x.household === 'couple' ? 'couple' : x.household === 'single' ? 'single' : 'client';

// ── Scoring ────────────────────────────────────────────────────────

/** What stands between a home and a client when the scores say no. */
export type ScoreStop = 'size' | 'too_big' | 'shared' | 'one_room' | 'over_lha' | 'over_budget' | 'area' | 'unsure';

/** How well a home suits a client, or null when it does not. */
export const scoreMatch = (p: PropertyLike, a: Applicant): Match | null => score(p, a, null);

/** The same, whatever is in the way: the match all the same, with each thing that would have stopped it. Null only for a
 *  client who is not being matched at all (housed, lost or on ice). */
export function scoreAnyway(p: PropertyLike, a: Applicant): { match: Match; stops: Array<{ rule: ScoreStop; why: string }> } | null {
  const stops: Array<{ rule: ScoreStop; why: string }> = [];
  const match = score(p, a, stops);
  return match && { match, stops };
}

function score(p: PropertyLike, a: Applicant, stops: Array<{ rule: ScoreStop; why: string }> | null): Match | null {
  if (!MATCHABLE_STAGES.has(a.stage) || isIced(a)) return null; // on ice: nothing offered until they are back
  const need = clientNeeds(a);
  const f = propertyFacts(p);
  const reasons: string[] = [];
  const cautions: string[] = [];
  let score = 0;
  // true to stop here; when everything is wanted, what is in the way is noted instead and it carries on
  const no = (rule: ScoreStop, why: string) => {
    if (!stops) return true;
    if (!stops.some((s) => s.rule === rule)) stops.push({ rule, why });
    return false;
  };
  const bedLabel = (b: number) => (b === 0 ? (f.kind === 'room' ? 'Room' : 'Studio') : `${b} bed`);
  const askLabel = (min: number, max: number) =>
    min === max ? (min === 0 ? 'studio' : `${min} bed`) : min === 0 ? `studio or ${max} bed` : `${min}-${max} bed`;

  const premiumRent = activeSettings().premiumRent;
  const premium = p.rent_pcm != null && p.rent_pcm > premiumRent;
  const premiumFit = premium && need.premiumOk !== null;

  // Size (a room for a family or a couple, or a studio for a family, never works)
  const isFamily = need.household === 'family' || need.children > 0;
  if (f.kind === 'room' && need.household === 'couple' && no('one_room', 'A room: a couple moving in')) return null;
  if ((f.kind === 'room' || f.kind === 'studio') && isFamily && no('size', `${f.kind === 'room' ? 'A room' : 'A studio'}: too small for a family`)) return null;
  if (f.shared && need.selfContained && no('shared', 'Shared kitchen or bathroom: they want nothing shared')) return null;
  if (f.beds == null) {
    cautions.push('Size not stated');
  } else if (need.beds) {
    const { min, max, asked } = need.beds;
    if (f.beds >= min && f.beds <= max) {
      score += 25;
      reasons.push(`${bedLabel(f.beds)} suits ${asked ? `their ask (${askLabel(min, max)})` : householdWords(need)}`);
    } else if (f.beds === 0 && f.kind === 'studio' && min === 1 && asked && !isFamily && !need.noStudio) {
      // a studio is paid at the 1 bed rate too, so whoever qualifies for one qualifies for the other: just after the 1 beds
      if (f.shared) {
        // an en-suite studio is paid the same, but the kitchen is not their own: worth asking, after the rest
        score += 8;
        cautions.push('En-suite studio, they asked for a 1 bed');
      } else {
        score += 18;
        reasons.push('Studio suits as well as a 1 bed');
      }
    } else if (f.beds < min) {
      if (isFamily && no('size', `${bedLabel(f.beds)}: they need ${min} bedrooms`)) return null; // too small for a family
      score += 3;
      cautions.push(`Smaller than asked (${askLabel(min, max)})`);
    } else if (f.beds - max === 1) {
      score += 6;
      cautions.push('Bigger than needed');
    } else if (premiumFit) {
      cautions.push('Much bigger than needed');
    } else if (no('too_big', `${bedLabel(f.beds)}: they need ${askLabel(min, max)}`)) {
      return null; // far too big to be affordable or suitable
    }
  }

  // Rent: against their budget if they gave one, otherwise against their LHA
  const lha = lhaCheck(p);
  const rent = p.rent_pcm ?? lha?.rent ?? null;
  // On UC alone: over the limit is not affordable, so not a match
  // (following their LHA, a property whose LHA is known is judged against it in matchRules instead)
  const flatCap = need.rentCap !== null && !(need.capFollowsLha && lha) ? need.rentCap : null;
  if (flatCap !== null && rent != null && rent > flatCap && no('over_lha', `${money(rent)} is over the ${money(flatCap)} limit for UC alone`)) return null;
  let judgedOnLha = false;
  if (premiumFit) {
    score += 15;
    reasons.push(`Over ${money(premiumRent)}, open to ${need.premiumOk} clients`);
  } else if (rent != null && need.budget) {
    const over = rent - need.budget;
    if (over <= 0) { score += 15; reasons.push(`${money(rent)} within ${money(need.budget)} budget`); }
    else if (over <= need.budget * 0.1) { score += 3; cautions.push(`${money(over)} over budget`); }
    else { score -= 20; cautions.push(`${money(over)} over budget`); }
  } else if (need.onBenefits && lha && rent != null) {
    // what they are entitled to (by household), in this property's LHA area
    const size = need.paid?.size ?? clientLhaSize(need.household, need.beds?.min ?? null) ?? lha.size;
    const entitled = rateFor(lha.area.brma, size) ?? lha.rate;
    const diff = Math.round(rent - entitled);
    const where = `${sizeWords(size)} LHA, ${lha.area.brma}`;
    judgedOnLha = true;
    if (diff <= 0) { score += 15; reasons.push(diff === 0 ? `At their LHA (${where})` : `${money(-diff)} under their LHA (${where})`); }
    else if (diff <= activeSettings().lhaLeeway) { score += 5; cautions.push(`${money(diff)} over their LHA (${where}): a small top-up`); }
    else { score -= 15; cautions.push(`${money(diff)} over their LHA (${where})`); }
  } else if (f.lha) {
    if (need.onBenefits) { score += 15; reasons.push(`${p.rent_text} rent, on benefits`); }
    else score += 5;
  }
  if (flatCap !== null) {
    if (rent == null) cautions.push(`On UC alone: check the rent is ${money(flatCap)} or less`);
    else if (!reasons.some((r) => /within|under their LHA|At their LHA|rent, on benefits/.test(r))) {
      score += 10;
      reasons.push(`${money(rent)} is within the ${money(flatCap)} limit for UC alone`);
    }
  }
  if (premium && !premiumFit && !judgedOnLha && !(need.budget && p.rent_pcm! <= need.budget)) {
    score -= 5;
    cautions.push(`Over ${money(premiumRent)}: check they can afford it`);
  }

  // Area, best fit first
  const askedArea = need.wantedAreas.find((x) => f.areas.has(x));
  const askedDistrict = f.district && need.wantedDistricts.includes(f.district) ? f.district : null;
  let boroughWant = f.borough ? need.wantedBoroughs.get(f.borough) : undefined;
  // "Central" covers central districts, not all of Lambeth or Camden: outside them it is only next door
  const offCentre = boroughWant?.ask === 'Wants Central London' && f.district !== null && !CENTRAL_DISTRICTS.has(f.district) ? boroughWant : undefined;
  if (offCentre) boroughWant = undefined;
  const ownCouncil = Boolean(f.borough && need.councilBorough === f.borough);
  const nextToWant = f.borough && !need.strictArea ? [...need.wantedBoroughs].find(([b]) => areNeighbours(b, f.borough!))?.[1] : undefined;
  const hasWants = need.wantedAreas.length > 0 || need.wantedDistricts.length > 0 || need.wantedBoroughs.size > 0;
  const nextToCouncil = Boolean(f.borough && need.councilBorough && areNeighbours(need.councilBorough, f.borough));
  const areaUnknown = !hasWants && !need.councilBorough && !need.flexible;
  let areaFit = true;
  if (askedArea) { score += 45; reasons.push(`Asked for ${titleCase(askedArea)}`); }
  else if (askedDistrict) { score += 40; reasons.push(`Asked for ${askedDistrict}`); }
  else if (boroughWant) { score += 32; reasons.push(boroughWant.why); }
  else if (ownCouncil) { score += 22; reasons.push(`Registered with ${f.borough} council`); }
  else if (offCentre) { score += 15; reasons.push(`Wants Central London, ${f.district} is just outside`); }
  else if (nextToWant) { score += 15; reasons.push(`${nextToWant.ask}, ${f.borough} is next door`); }
  else if (nextToCouncil && !hasWants) { score += 12; reasons.push(`${f.borough} is next door to their council (${need.councilBorough})`); }
  else if (need.flexible && !hasWants) { score += 8; reasons.push('Open to any area'); }
  else if (areaUnknown) { score += 5; cautions.push('Area not stated: ask them'); }
  else if (need.outOfArea && f.borough) {
    // out of borough, shown as they are in temporary accommodation or homeless tonight
    score += 3;
    const theirs = hasWants ? `Wants ${need.askNames.slice(0, 2).join(' or ') || 'another area'}` : `Their council is ${need.councilBorough ?? 'elsewhere'}`;
    cautions.push(`${theirs}, this is ${f.borough} (shown as they are ${need.outOfArea === 'homeless tonight' ? 'homeless tonight' : 'in temporary accommodation'})`);
  }
  else if (hasWants && f.borough) {
    const names = need.askNames.slice(0, 3);
    const wants = `Wants ${names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}` : names[0] ?? 'another area'}`;
    if (need.openToOthers && !need.strictArea) {
      score += 3;
      cautions.push(`${wants}, this is ${f.borough} (says they are open to other areas)`);
    } else {
      areaFit = false;
      score -= 30;
      cautions.push(`${wants}, this is ${f.borough}`);
    }
  } else {
    areaFit = false;
  }
  if (ownCouncil && (askedArea || askedDistrict || boroughWant)) {
    score += 5; // their own council's area as well as their ask
  }

  // Needs: step-free, and for families the lower floors (a pram up three flights is no fun)
  if (need.needsStepFree) {
    if (f.access === 'step_free') { score += 10; reasons.push(f.floor === 0 ? 'Ground floor, as they need' : f.lift ? 'Has a lift, as they need step-free' : 'Ground floor / step-free'); }
    else if (f.floor != null && f.floor !== 0) cautions.push(`Needs step-free, this is ${f.floor < 0 ? 'a basement' : `floor ${f.floor}`}: check for a lift`);
    else cautions.push('Needs ground floor or step-free: check');
  } else if (isFamily && f.floor != null) {
    if (f.floor === 0) { score += 4; reasons.push('Ground floor, easy with children'); }
    else if (f.lift) score += 2;
    else if (f.floor >= 3) { score -= 4; cautions.push(`Floor ${f.floor} with no lift: hard with children`); }
  }
  if (need.furnished === 'yes' && f.furnished === true) { score += 5; reasons.push(p.furnished ?? 'Furnished'); }
  if (need.furnished === 'no' && f.furnished === true) cautions.push('Wants unfurnished');

  // Priority
  const tier = effectiveTier(a);
  if (tier === 1) { score += 10; reasons.push(tierLabel(1)); } else if (tier === 2 && tierCount() > 2) { score += 4; }
  if (isUrgent(a)) { score += 10; reasons.push(`Urgent: ${URGENCY_LABEL[a.urgency ?? ''] ?? a.urgency}`); }

  const rentFit = reasons.some((r) => /within|rent, on benefits|under their LHA|At their LHA/.test(r));
  if (!premiumFit) { // the premium rule always offers it
    const elsewhere = () => cautions.find((c) => /^Wants /.test(c)) ?? (need.councilBorough && f.borough ? `Their council is ${need.councilBorough}, this is ${f.borough}` : 'Not known to be where they want');
    if (!areaFit && !rentFit && !isUrgent(a) && no('area', elsewhere())) return null;
    if (score < 30) {
      const is = (re: RegExp) => cautions.find((c) => re.test(c));
      const budget = is(/ over budget$/), lhaOver = is(/over their LHA/), small = is(/^Smaller than asked/), big = is(/igger than needed$/);
      const [rule, why]: [ScoreStop, string] = !areaFit ? ['area', elsewhere()] : budget ? ['over_budget', budget] : lhaOver ? ['over_lha', lhaOver]
        : small ? ['size', small] : big ? ['too_big', big] : ['unsure', 'Not enough known to say it fits'];
      if ((!stops || !stops.length) && no(rule, why)) return null;
    }
  }
  // Good and strong mean the area fits: an unknown or different area is never better than possible
  const areaOff = areaUnknown || !areaFit || cautions.some((c) => /open to other areas|\(shown as they are/.test(c));
  // and so does the size, when they asked for one: a place nobody has recorded the size of is only a maybe
  const sizeOff = (f.beds == null && need.beds?.asked === true) || cautions.some((c) => /^En-suite studio, they asked/.test(c));
  // a studio for someone who asked for a 1 bed fits, but the 1 beds come first
  const studioToo = reasons.some((r) => /^Studio suits as well/.test(r));
  const strength: Strength = areaOff || sizeOff ? 'possible' : score >= 70 && !studioToo ? 'strong' : score >= 45 ? 'good' : 'possible';
  return { applicant: a, score, strength, reasons, cautions };
}

const RANK: Record<Strength, number> = { strong: 0, good: 1, possible: 2 };
const byBest = (x: Match, y: Match) =>
  RANK[x.strength] - RANK[y.strength] || y.score - x.score || effectiveTier(x.applicant) - effectiveTier(y.applicant);

/** Settings can hide "Possible" matches. */
const shown = (m: Match) => m.strength !== 'possible' || activeSettings().showPossibleMatches;

/**
 * The few to act on first, sized to how many qualify: every strong match (up
 * to 5), topped up with good ones to make 3, or the top 2 possibles when
 * nothing better fits. The list must already be sorted best first. `most` caps
 * it (a client's page suggests the best 1 to 3).
 */
export function bestFew<T>(sorted: T[], strength: (t: T) => Strength, most = 5): T[] {
  const strong = sorted.filter((t) => strength(t) === 'strong').slice(0, Math.min(5, most));
  const good = sorted.filter((t) => strength(t) === 'good').slice(0, Math.max(0, Math.min(3, most) - strong.length));
  const best = [...strong, ...good];
  return best.length ? best : sorted.slice(0, Math.min(2, most));
}

/** A reason or caution without its detail in brackets, for one-line lists: "£4 under their LHA". */
export const brief = (s: string) => s.replace(/\s*\([^)]*\)/g, '');

export function matchesForProperty(p: PropertyLike, applicants: Applicant[]): Match[] {
  return applicants.map((a) => scoreMatch(p, a)).filter((m): m is Match => m !== null && shown(m)).sort(byBest);
}

export interface PropertyMatch<P extends PropertyLike> { property: P; match: Match }

export function matchesForApplicant<P extends PropertyLike>(a: Applicant, properties: P[]): PropertyMatch<P>[] {
  return properties
    .map((property) => ({ property, match: scoreMatch(property, a) }))
    .filter((x): x is PropertyMatch<P> => x.match !== null && shown(x.match))
    .sort((x, y) => byBest(x.match, y.match));
}
