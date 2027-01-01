// A client's profile: everything Keel knows or can work out about them, put together to say where they can be
// placed. Each fact says where it came from: recorded on the form, read from what they wrote, or worked out.
//
//   who is moving in    the form, else read from their message ("I am interested in a 1 bedroom or studio flat"
//                       with nobody else mentioned reads as one adult)
//   age and age band    their date of birth, else an age they gave ("I'm 28")
//   the rate they get   families by bedrooms; couples, single people 35 or over, and under-35s exempt from the
//                       shared rate: 1 bed; other under-35s: the shared accommodation rate (SAR)
//   where to place them the LHA areas their available matches are in, counting the properties whose rent is
//                       within the LHA they are paid there; focus boroughs first
//   what to ask next    the answers that would change where they can go
//
// Read-only: nothing here changes the record. `sureAnswers` lists what can be filled in with one tap.

import type { Applicant, SarReason } from './types';
import { benefitCapOf, benefitsOf, councilOf, effectiveTier, householdOf, isWorking, sharedRateExempt } from './search';
import type { HouseholdKey } from './search';
import { readAgeText, readHouseholdText, readNotes } from './readNotes';
import type { Suggestion } from './readNotes';
import { cappedRentFor, clientNeeds, paidRoomsOf, peopleWords } from './propertyMatch';
import { matchesForApplicant, overTheirLha } from './matchRules';
import type { RuleOptions, RuleProperty } from './matchRules';
import { areaDoubt, lhaAreaFor, lhaCheck, rateFor, sizeWords } from './lha';
import type { LhaSize } from './lha';
import { boroughOf, focusRank } from './councils';
import { inGreaterLondon } from './propertyChecks';
import { LONDON_BOROUGHS, placesInCouncilBox } from './london';
import type { CouncilScheme } from './councils';
import { fromHousingOfficer } from './money';
import { money } from './format';
import { todayIso } from './calls';
import { activeSettings } from './settings';
import { HOUSEHOLD_LABEL, tierCount } from './tiering';

export type Source = 'recorded' | 'read' | 'worked out' | 'not known';
export interface Known<T> { value: T | null; how: Source; why?: string }
export type RateType = 'uc_35_plus' | 'sar_exempt' | 'under_35_standard' | 'couples' | 'families';
export const RATE_TYPE_WORDS: Record<RateType, string> = {
  uc_35_plus: '35 plus', sar_exempt: 'Exempt from the shared rate', under_35_standard: 'Under 35 standard',
  couples: 'Couple', families: 'Family',
};

export interface Place {
  brma: string;
  /** the LHA they are paid there, for their size */
  rate: number | null;
  /** available matching properties within that LHA */
  fits: number;
  /** the cheapest of them */
  best: { address: string; rent: number } | null;
  focus: boolean;
  /** how many of those that fit have an LHA area nobody is sure of (`areaDoubt`) */
  unsure: number;
}

export interface ClientProfile {
  household: Known<HouseholdKey>;
  age: Known<number>;
  ageBand: Known<'under_35' | '35_plus'>;
  /** reasons they may be exempt from the shared rate (to check) */
  exemptions: string[];
  rateType: Known<RateType>;
  size: Known<LhaSize>;
  /** rentCap: the most they can be matched to on UC alone (Team settings), or null when the limit does not apply */
  benefits: { uc: boolean | null; pip: boolean | null; lcwra: boolean | null; working: boolean | null; rentCap: number | null; capFollowsLha: boolean;
    /** the benefit cap applies: the most their rent can be, whatever the LHA is there (Team settings) */
    capLimit: number | null; cap: Applicant['benefit_cap'] | null; capWhy: string | null };
  wants: { beds: string | null; areas: string[]; anywhere: boolean; selfContained: boolean; stepFree: boolean };
  council: { name: string | null; route: 'housing officer' | 'council' | 'self'; incentive: string | null; incentiveMax: number | null };
  places: Place[];
  toAsk: Array<{ what: string; why: string }>;
  summary: string;
  /** suggestions from their notes sure enough to fill in with one tap (nothing already answered is changed) */
  sureAnswers: Suggestion[];
  /** the household recorded and their own words disagree: "Check household: notes say a couple" */
  householdCheck: string | null;
}

const yearsSince = (iso: string, today: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
};

/** Why someone is exempt from the shared accommodation rate (0039: applicants.sar_exempt_reason), in words. */
export const SAR_REASON_WORDS: Record<SarReason, string> = {
  hostel: 'Hostel stay of 3 months or more', care_leaver: 'Care leaver under 25', domestic_abuse: 'Domestic abuse',
  mappa: 'Managed under MAPPA', pip: 'PIP daily living', other: 'Other exemption',
};

// what their words say, and the recorded reason it points to
const EXEMPTION_LEADS: Array<{ re: RegExp; words: string; reason: SarReason; sure: boolean }> = [
  { re: /\b(care leaver|leaving care|left care|in care until|foster care)\b/i, words: 'Care leaver (exempt until 25)', reason: 'care_leaver', sure: true },
  { re: /\b(hostel|ymca|salvation army|homeless project|supported (?:housing|accommodation))\b/i, words: 'Hostel stay (exempt if 3 months or more in a homeless hostel)', reason: 'hostel', sure: true },
  { re: /\b(mappa|probation|released from prison|on licence)\b/i, words: 'MAPPA or probation (exempt if managed under MAPPA)', reason: 'mappa', sure: true },
  { re: /\b(domestic (?:abuse|violence)|fled|fleeing|refuge)\b/i, words: 'Domestic abuse (may be exempt: check)', reason: 'domestic_abuse', sure: false },
];
// an exemption named outright: "exemption letter", "SAR exempt", "exempt from the shared rate"
const SAYS_EXEMPT = /\b(exemption(?: letter)?|sar[- ]exempt|exempt from (?:the )?(?:shared|sar)\b|shared (?:accommodation )?rate exemption)/i;

/** Reasons a client under 35 may not be held to the shared rate, from their situation and notes. Each is a lead to
 *  check, never assumed, unless it is recorded (0039). (PIP is not a lead: it exempts them outright.) */
export function exemptionsFrom(a: Applicant): string[] {
  return exemptionLeads(a).map((l) => l.words);
}

/** The leads behind `exemptionsFrom`, with the reason each points to and whether their words name an exemption. */
export function exemptionLeads(a: Pick<Applicant, 'notes' | 'requirements' | 'housing_situation'>): Array<{ words: string; reason: SarReason; sure: boolean; said: boolean }> {
  const text = [a.notes, a.requirements, a.housing_situation].filter(Boolean).join(' \n ');
  const said = SAYS_EXEMPT.test(text);
  const out = EXEMPTION_LEADS.filter((l) => l.re.test(text)).map((l) => ({ words: l.words, reason: l.reason, sure: l.sure, said }));
  if (!out.length && said) out.push({ words: 'Says they have an exemption from the shared rate (check which)', reason: 'other', sure: false, said });
  return out;
}

/** Suggest marking a client exempt from the shared rate (refinement item 1): their situation is a hostel, or their
 *  notes mention an exemption, and nobody has recorded either way yet. Null when there is nothing to suggest. */
export function sarSuggestion(a: Applicant): { reason: SarReason; why: string } | null {
  if (!('sar_exempt' in a) || a.sar_exempt != null || sharedRateExempt(a)) return null;
  const leads = exemptionLeads(a);
  const hostelNow = /\b(hostel|ymca)\b/i.test(a.housing_situation ?? '');
  const lead = leads.find((l) => l.said || (l.reason === 'hostel' && hostelNow)) ?? (hostelNow ? { words: 'Lives in a hostel', reason: 'hostel' as SarReason } : null);
  return lead ? { reason: lead.reason, why: lead.words } : null;
}

/** Who is moving in, their age and age band, and the LHA rate they are paid at. Used by the profile and by matching. */
export interface RateFacts {
  household: Known<HouseholdKey>;
  /** adults moving in, the client included: recorded (more than the standard 1), 2 for a couple, else their own words */
  adults: Known<number>;
  age: Known<number>;
  ageBand: Known<'under_35' | '35_plus'>;
  exemptions: string[];
  rateType: Known<RateType>;
  size: Known<LhaSize>;
}

const rateCache = new WeakMap<Applicant, { today: string; facts: RateFacts }>();

export function rateOf(a: Applicant, today = todayIso()): RateFacts {
  const hit = rateCache.get(a);
  if (hit && hit.today === today) return hit.facts;
  const text = [a.notes, a.requirements].filter(Boolean).join('\n');

  // Who is moving in
  const recorded = householdOf(a);
  const read = recorded ? null : readHouseholdText(text);
  const household: Known<HouseholdKey> = recorded ? { value: recorded, how: a.household_type ? 'recorded' : 'worked out', why: a.household_type ? undefined : 'from adults and children' }
    : read ? { value: read.type, how: 'read', why: read.note ?? `“${text.slice(read.at, read.at + read.length)}”` } : { value: null, how: 'not known' };

  // Age: the date of birth, else the age band recorded (0023), else an age they gave
  const ageRead = a.date_of_birth ? null : readAgeText(text);
  const age: Known<number> = a.date_of_birth ? { value: yearsSince(a.date_of_birth, today), how: 'recorded' }
    : ageRead?.age != null ? { value: ageRead.age, how: 'read', why: `“${text.slice(ageRead.at, ageRead.at + ageRead.length)}”` } : { value: null, how: 'not known' };
  const ageBand: Known<'under_35' | '35_plus'> = a.date_of_birth && age.value != null ? { value: age.value < 35 ? 'under_35' : '35_plus', how: 'recorded' }
    : a.age_band ? { value: a.age_band, how: 'recorded' }
    : age.value != null ? { value: age.value < 35 ? 'under_35' : '35_plus', how: age.how }
    : ageRead?.band ? { value: ageRead.band, how: 'read' } : { value: null, how: 'not known' };
  const exemptions = exemptionsFrom(a);

  // The rate they are paid at
  const h = household.value;
  const needs = clientNeeds(a);
  let rateType: Known<RateType>;
  let size: Known<LhaSize>;
  if (h === 'family') {
    // the bedrooms their household is paid for (the bedroom standard), what they asked for believed within it
    rateType = { value: 'families', how: household.how };
    const paid = needs.paid ?? paidRoomsOf(1, needs.children, needs.beds?.asked ? needs.beds.min : null, false);
    const who = peopleWords(paid);
    const bedrooms = (n: number) => `${n} ${n === 1 ? 'bedroom' : 'bedrooms'}`;
    size = paid.asked === null ? { value: paid.size, how: 'worked out', why: who }
      : paid.asked === paid.size ? { value: paid.size, how: a.bedrooms_needed != null ? 'recorded' : 'read', why: `${a.bedrooms_needed != null ? 'needs' : 'asked for'} ${bedrooms(paid.asked)}` }
      : { value: paid.size, how: 'worked out', why: `${who}: paid for ${bedrooms(paid.size)}, though they asked for ${paid.asked}` };
  } else if (h === 'couple') {
    rateType = { value: 'couples', how: household.how };
    size = { value: 1, how: 'worked out', why: 'a couple is paid the 1 bed rate' };
  } else if (h === 'single' || h === 'other') {
    if (ageBand.value === '35_plus') {
      rateType = { value: 'uc_35_plus', how: ageBand.how };
      size = { value: 1, how: 'worked out', why: '35 or over: the 1 bed rate' };
    } else if (sharedRateExempt(a)) {
      // PIP: never the shared rate, so their age does not change what they are paid
      rateType = { value: 'sar_exempt', how: a.pip === true ? 'recorded' : 'read', why: 'gets PIP' };
      size = { value: 1, how: 'worked out', why: 'PIP: never held to the shared rate' };
    } else if (a.sar_exempt === true) {
      // recorded as exempt (0039): the 1 bed rate whatever their age
      const why = a.sar_exempt_reason ? SAR_REASON_WORDS[a.sar_exempt_reason] : 'exempt from the shared rate';
      rateType = { value: 'sar_exempt', how: 'recorded', why };
      size = { value: 1, how: 'worked out', why: `exempt from the shared rate: ${why.toLowerCase()}` };
    } else if (ageBand.value === 'under_35') {
      // read from their notes only while nobody has recorded either way (false means checked, not exempt)
      const exempt = a.sar_exempt !== false && exemptionLeads(a).some((l) => l.sure);
      const lead = exemptionLeads(a).find((l) => l.sure)?.words ?? exemptions[0];
      rateType = exempt ? { value: 'sar_exempt', how: 'worked out', why: lead } : { value: 'under_35_standard', how: ageBand.how };
      size = exempt ? { value: 1, how: 'worked out', why: `under 35 but ${lead.toLowerCase()}` } : { value: 'shared', how: 'worked out', why: 'under 35: the shared accommodation rate' };
    } else {
      rateType = { value: null, how: 'not known', why: 'needs their age' };
      size = { value: null, how: 'not known', why: '1 bed rate if 35 or over, the shared rate if under' };
    }
  } else {
    rateType = { value: null, how: 'not known' };
    size = { value: null, how: 'not known' };
  }
  // Adults moving in. The record's 1 is only the standard, so it counts when more than 1; a couple is 2; otherwise their
  // own words ("2 adults", "me and my son, 24"), read only while the record says nothing more
  const adultsRead = read ?? (h === 'other' && (a.adults ?? 1) <= 1 ? readHouseholdText(text) : null);
  const adults: Known<number> = (a.adults ?? 0) > 1 ? { value: a.adults!, how: 'recorded' }
    : h === 'couple' ? { value: 2, how: household.how, why: 'a couple' }
    : adultsRead?.adults ? { value: adultsRead.adults, how: 'read', why: adultsRead.note ?? `“${text.slice(adultsRead.at, adultsRead.at + adultsRead.length)}”` }
    : h === 'single' ? { value: 1, how: household.how }
    : { value: null, how: 'not known' };
  const facts = { household, adults, age, ageBand, exemptions, rateType, size };
  rateCache.set(a, { today, facts });
  return facts;
}

/** When the household recorded on the form and what their own words say disagree: "family with 3 children" for a client
 *  recorded as single, or 3 children where 1 is recorded. Null when they agree, or when only one of them says anything.
 *  The record is never changed by this: it asks someone to check. */
export function householdCheck(a: Applicant): string | null {
  const recorded = a.household_type;
  if (recorded !== 'single' && recorded !== 'couple' && recorded !== 'family' && recorded !== 'other') return null;
  const read = readHouseholdText([a.notes, a.requirements].filter(Boolean).join('\n'));
  if (!read || read.confidence < 0.75) return null;
  const words = read.type === 'family' ? (read.children ? `a family with ${read.children} ${read.children === 1 ? 'child' : 'children'}` : 'a family with children')
    : read.type === 'couple' ? 'a couple' : read.type === 'single' ? 'single' : read.adults ? `${read.adults} adults` : 'more than one adult';
  if (read.type !== recorded) return `Check household: notes say ${words}`;
  if (recorded === 'family' && read.children && (a.children ?? 0) > 0 && read.children !== a.children) return `Check household: notes say ${read.children} ${read.children === 1 ? 'child' : 'children'}, ${a.children} recorded`;
  return null;
}

/** What a client is missing that decides their tier and rate: UC, their age (single people), who is moving in and their
 *  council. Read answers (from their notes) count as known. */
export function needsInfo(a: Applicant, today = todayIso()): string[] {
  const r = rateOf(a, today);
  const out: string[] = [];
  if (a.on_uc == null && !benefitsOf(a).some((b) => b.key === 'uc')) out.push('UC');
  if (!r.household.value) out.push('household');
  if ((r.household.value === 'single' || r.household.value === 'other' || !r.household.value) && !r.ageBand.value) out.push('age');
  if (!councilOf(a)) out.push('council');
  return out;
}

/** For a client in the last tier ("everyone else") whose tier was not set by hand: what is missing, so their badge says
 *  "Needs info" (brief A7). Empty for everyone else. */
export function tierNeeds(a: Applicant, today = todayIso()): string[] {
  if (a.tier_locked) return [];
  if (effectiveTier(a) !== tierCount()) return [];
  return needsInfo(a, today);
}

/** Answers their notes give, sure enough to fill in with one tap; never one already answered. */
export const sureAnswersOf = (a: Applicant): Suggestion[] => readNotes(a).suggestions.filter((s) => s.confidence >= 0.7 && !s.current);

/** Those gaps inside a sentence: "age band, UC, PIP or LCWRA". */
export const gapWords = (gaps: string[]) => gaps.map((g) => (/^(UC|PIP)/.test(g) ? g : g.toLowerCase())).join(', ');

/** The answers matching needs (Step 6) that are still missing: where they want to live, age band, who is moving in,
 *  UC, the benefit cap and PIP or LCWRA. */
export function matchingGaps(a: Applicant, today = todayIso()): string[] {
  const r = rateOf(a, today);
  const needs = clientNeeds(a);
  const text = [a.notes, a.requirements, placesInCouncilBox(a.council || a.referring_borough)].filter(Boolean).join('\n');
  const out: string[] = [];
  if (!a.postcode_area?.trim() && !needs.askNames.length && !needs.flexible && !/\blondon\b/i.test(text)) out.push('Postcode area');
  if (!r.household.value) out.push('Who is moving in');
  // with PIP their age does not change the rate, so it is not needed for matching
  if ((r.household.value === 'single' || r.household.value === 'other' || !r.household.value) && !r.ageBand.value && !sharedRateExempt(a) && a.sar_exempt !== true) out.push('Age band');
  if (a.on_uc == null && !benefitsOf(a).some((b) => b.key === 'uc')) out.push('UC');
  if ('benefit_cap' in a && !benefitCapOf(a).status && a.on_uc !== false) out.push('Benefit cap');
  if (a.pip == null && a.lcwra == null) out.push('PIP or LCWRA');
  return out;
}

/** The only answer that holds a client up: who is moving in, as it decides the size of home. Age, PIP or LCWRA, the benefit
 *  cap, UC and the area can be not known: homes are still found, and each one says what to check first (matchRules.ts). */
const HOLDS_UP: ReadonlySet<string> = new Set(['Who is moving in']);
export const holdsUp = (gaps: string[]): string[] => gaps.filter((g) => HOLDS_UP.has(g));

/** Everything known or worked out about a client, and where they can be placed among the properties given. */
export function profileOf(a: Applicant, opts: { properties?: Array<RuleProperty & { status?: string }>; schemes?: CouncilScheme[]; today?: string; rules?: RuleOptions } = {}): ClientProfile {
  const today = opts.today ?? todayIso();
  const text = [a.notes, a.requirements].filter(Boolean).join('\n');
  const toAsk: ClientProfile['toAsk'] = [];

  const { household, age, ageBand, exemptions, rateType, size } = rateOf(a, today);
  const h = household.value;
  const needs = clientNeeds(a);
  if (!household.value) toAsk.push({ what: 'Who is moving in', why: 'decides the size of home and the rate they are paid' });
  if ((h === 'single' || h === 'other') && !ageBand.value && !sharedRateExempt(a) && a.sar_exempt !== true) {
    toAsk.push({ what: 'Their date of birth', why: 'under 35 they are paid the shared rate unless exempt; 35 or over, the 1 bed rate' });
  }

  // Benefits
  const has = (k: string) => benefitsOf(a).some((b) => b.key === k);
  const working = a.work_status ? isWorking(a) : null;
  const benefits = {
    uc: a.on_uc ?? (has('uc') ? true : null), pip: a.pip ?? (has('pip') ? true : null), lcwra: a.lcwra ?? (has('lcwra') ? true : null),
    working, rentCap: needs.rentCap, capFollowsLha: needs.capFollowsLha, capLimit: benefitCapOf(a).status === 'capped' ? cappedRentFor(h) : null, cap: benefitCapOf(a).status, capWhy: benefitCapOf(a).why,
  };
  if (benefits.uc === null) toAsk.push({ what: 'Whether they are on Universal Credit', why: 'LHA only pays the rent for people on UC or housing benefit' });
  if (benefits.uc && benefits.pip === null && benefits.lcwra === null) toAsk.push({ what: 'PIP or LCWRA', why: `either lifts the ${activeSettings().ucOnlyCapFollowsLha ? 'limit of their LHA on UC alone' : `${money(activeSettings().ucOnlyRentCap)} limit on UC alone`} and the benefit cap; PIP also means never the shared rate` });
  const capTo = cappedRentFor(h);
  if (benefits.uc && !working && !benefits.cap) toAsk.push({ what: 'Whether the benefit cap applies to them', why: capTo !== null ? `if it does, they are only offered homes up to ${money(capTo)}` : 'a capped household may not cover the full LHA' });

  // What they asked for
  const bedsWords = needs.beds ? (needs.beds.min === needs.beds.max ? (needs.beds.min === 0 ? 'a studio' : `a ${needs.beds.min} bed`) : needs.beds.min === 0 ? `a studio or ${needs.beds.max} bed` : `${needs.beds.min} to ${needs.beds.max} bed`) : null;
  // "Area: london", "anywhere in London": London as a whole (and a London council means London too)
  const saysLondon = /\blondon\b/i.test([text, placesInCouncilBox(a.council || a.referring_borough)].filter(Boolean).join('\n'));
  const wants = { beds: bedsWords, areas: needs.askNames.length ? needs.askNames : saysLondon ? ['London'] : [], anywhere: needs.flexible, selfContained: needs.selfContained, stepFree: needs.needsStepFree };
  if (!needs.askNames.length && !wants.anywhere) {
    toAsk.push(saysLondon ? { what: 'Which parts of London', why: 'London has 14 LHA areas, each with its own rate' }
      : { what: 'Where they can live', why: 'without an area, every London LHA area is tried' });
  }

  // Council, and the incentive that might come with them
  const councilName = councilOf(a);
  const route: ClientProfile['council']['route'] = fromHousingOfficer(a) ? 'housing officer' : councilName ? 'council' : 'self';
  const scheme = councilName ? (opts.schemes ?? []).find((s) => boroughOf({ council: s.council }) === councilName) ?? null : null;
  const incentive = scheme
    ? `${scheme.registered ? 'Registered with' : 'Not yet registered with'} ${scheme.scheme_name ?? `${councilName}'s scheme`}${scheme.max_incentive != null ? `, up to ${money(scheme.max_incentive)}` : ''}`
    : route === 'housing officer' ? 'Officer referral: an incentive often comes with it' : councilName ? `No scheme recorded for ${councilName}` : null;
  if (!councilName) toAsk.push({ what: 'Their council', why: 'the council pays the incentive, and its scheme decides how' });
  else if (a.council_registered == null) toAsk.push({ what: `Whether they are on ${councilName}'s housing register`, why: 'most incentives need it' });

  // Where to place them: the LHA areas their available matches are in, counted by what fits their LHA there
  // a client who wants London (or whose council is in London) is not placed outside it, unless they named somewhere outside
  const londonOnly = (saysLondon || (councilName !== null && LONDON_BOROUGHS.has(councilName)))
    && !needs.askNames.some((n) => { const b = boroughOf({ borough: n }); return b !== null && !LONDON_BOROUGHS.has(b); });
  const available = (opts.properties ?? []).filter((p) => (!p.status || p.status === 'void' || p.status === 'under_offer')
    && (!londonOnly || inGreaterLondon({ postcode: p.postcode, address_line: p.address_line, borough: p.borough }) !== false));
  const byArea = new Map<string, Place>();
  // by the same rules as their list of homes, so the two never disagree
  for (const { property: p, match } of matchesForApplicant(a, available, opts.rules)) {
    const check = lhaCheck(p);
    if (!check) continue;
    const brma = check.area.brma;
    const rate = size.value ? rateFor(brma, size.value) : check.rate;
    const rent = check.rent ?? p.rent_pcm ?? null;
    const place = byArea.get(brma) ?? { brma, rate, fits: 0, best: null, focus: false, unsure: 0 };
    const borough = boroughOf({ borough: p.borough ?? null });
    if (borough && focusRank(borough) === 0) place.focus = true;
    if (rent !== null && !overTheirLha(match)) {
      place.fits += 1;
      if (areaDoubt(p)) place.unsure += 1;
      if (!place.best || rent < place.best.rent) place.best = { address: p.address_line, rent };
    }
    byArea.set(brma, place);
  }
  // with nothing in stock that fits, still say what they are paid in the areas they want (or their council's)
  if (![...byArea.values()].some((x) => x.fits > 0)) {
    const boroughs = [...needs.wantedBoroughs.keys(), ...(councilName ? [councilName] : [])];
    for (const b of boroughs) {
      const area = lhaAreaFor({ address_line: '', postcode: null, borough: b, property_type: null, bedrooms: null, rent_pcm: null, rent_text: null });
      if (!area || byArea.has(area.brma)) continue;
      byArea.set(area.brma, { brma: area.brma, rate: size.value ? rateFor(area.brma, size.value) : null, fits: 0, best: null, focus: focusRank(b) === 0, unsure: 0 });
    }
  }
  const places = [...byArea.values()].sort((x, y) => y.fits - x.fits || Number(y.focus) - Number(x.focus) || (y.rate ?? 0) - (x.rate ?? 0)).slice(0, 4);

  // One line
  const who = h ? `${HOUSEHOLD_LABEL[h] ?? h}${household.how === 'read' ? ' (from their message)' : ''}` : 'Household not known';
  const ageWords = age.value != null ? `${age.value}` : ageBand.value ? (ageBand.value === 'under_35' ? 'under 35' : '35 or over') : 'age not known';
  const paid = size.value ? `paid the ${sizeWords(size.value)} rate` : h === 'single' || h === 'other' ? 'paid the 1 bed rate if 35 or over, the shared rate if under' : null;
  const where = wants.areas.length ? `in ${wants.areas.slice(0, 3).join(', ')}` : wants.anywhere ? 'anywhere' : null;
  const fit = places.reduce((s, p) => s + p.fits, 0);
  const summary = [
    `${who}, ${ageWords}${benefits.uc ? ', on UC' : ''}.`,
    bedsWords || where ? `Wants ${[bedsWords, where].filter(Boolean).join(' ')}${wants.selfContained ? ', nothing shared' : ''}.` : null,
    paid ? `${paid[0].toUpperCase()}${paid.slice(1)}.` : null,
    opts.properties ? (fit ? `${fit} available ${fit === 1 ? 'property fits' : 'properties fit'} within their LHA.` : 'No available property fits within their LHA yet.') : null,
  ].filter(Boolean).join(' ');

  const sureAnswers = sureAnswersOf(a);

  return { household, age, ageBand, exemptions, rateType, size, benefits, wants, council: { name: councilName, route, incentive, incentiveMax: scheme?.max_incentive ?? null }, places, toAsk, summary, sureAnswers, householdCheck: householdCheck(a) };
}
