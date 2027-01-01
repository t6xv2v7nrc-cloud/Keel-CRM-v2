// Matching rules (Step 6 of the update brief), on top of the scores in propertyMatch.ts. A property is offered to a
// client only when:
//   LHA       the rent is within the LHA the client is paid in the property's LHA area (BRMA): under-35s on the shared
//             rate, couples, 35 plus and SAR-exempt on the 1 bed rate, families by bedrooms. This wins for everyone,
//             premium properties included; the rest are back-ups (and shown in red on Properties with "Show over LHA").
//   UC alone  the limit for clients on UC alone (Team settings, £1,100), applied in propertyMatch.ts.
//   the cap   a client the benefit cap applies to is held to the lower of their LHA and Team settings' limit for capped
//             clients (£1,100 as standard), plus any top-up, whatever the switches say. Not recorded yet, a home over it
//             is offered with an amber to ask first.
//   kind      a shared kitchen or HMO room never goes to a couple or a family; for an under-35 on the shared rate the
//             LHA rule keeps it within that rate. A property marked as suiting some clients goes only to those.
//   size      a family is never offered fewer bedrooms than they asked for or, when they did not say, than their
//             household needs; one with fewer bedrooms than their LHA pays for (a couple with three boys who asked for
//             a 2 bed) is offered with an amber "check they are happy to share".
//   household a home with 2 bedrooms or more is never offered to a client whose household is not known: ask first.
//   area      its LHA area is one the client wants (the areas, districts or postcode areas they gave; "London" is every
//             London area; with nothing given, their council's and the councils next door). Clients open to anywhere,
//             or who never said, are not held to it (it says so instead).
//   London    a client sent by a London housing officer is never offered anything outside Greater London; the "Show
//             outside London" switch shows it with an amber warning.
//   turned down  once a client has turned a place down, nothing else in that building is offered to them ("Flat 2" at
//             the same address as the "Flat 1" they said no to), unless they are already going for it.
//   stairs    a client who needs ground floor or step-free is never offered an upper floor with no lift recorded. One
//             whose floor nobody has said is offered with an amber "ask first" (never as Strong).
//   1 bed     a single person who asked for a 1 bed is offered studios too, after the 1 beds: both are paid at the 1 bed rate
//             (the owner's rule, 26 December 2026). Never a room, nor a studio when they said no to one or asked for 2 beds.
//   2 adults  two or more adults moving in (a couple, or an adult with a grown-up son) are never offered a studio or a
//             room, whatever they asked for (the owner's rule, December 2026).
//   top-up    over their LHA is hidden only when it is more than they said they can top up (applicants.max_top_up, 0030)
//             or, with PIP, LCWRA or work, more than their budget reaches (Team settings `budgetOverLha`).
//   too far   a client who must live near someone or something (anchor, 0033) is never offered a place further than the
//             journey they said they can make; the rest are ranked by how near they are.
//   women     a client who needs a women-only place is only offered one (female_only, 0034).
//   landlord  a landlord's own rules (landlord_criteria, 0035: ages, benefits they take) are kept to.
// None of these is a deal breaker (the owner's rule, 26 December 2026): every one can be let go on the page, and `backups`
// gives the homes (or clients) behind them, each with what is in the way, the least first. Back-ups are never counted as
// fits, never recommended and never sent in one go.
// Warnings that do not hide: red when the property has not been confirmed available for over 7 days (0031), amber when
// there are no photos or video to send (0032).
// When nothing fits, `closeMatches` says which homes have one thing in the way, and what to ask.
// A client's list is ranked: known size and way in, then self-contained, then en-suite, then rooms; exempt housing association places first for
// PIP and ESA clients; nearest to their anchor (else their areas); with photos; the most room under their LHA.
// Every match then carries one line saying why it fits, and what Keel could expect from it: the letting fee from the
// provider's usual terms, and the council incentive (on Finances already, else the most the council's scheme pays, else
// "likely" for an officer referral). On a property, clients with an incentive come first.

import type { Applicant, Deal, Property, Provider, Receivable } from './types';
import type { CouncilScheme } from './councils';
import { boroughOf } from './councils';
import { accessOf, bestFew, brief, cappedRentFor, clientNeeds, floorOf, placeFacts, scoreAnyway, scoreMatch } from './propertyMatch';
import type { Match, PropertyLike, ScoreStop, Strength } from './propertyMatch';
import { rateOf } from './clientProfile';
import { accommodationOf, inGreaterLondon } from './propertyChecks';
import { areaDoubt, brmaOfDistrict, brmasOfBorough, lhaCheck, lhaSizeOf, lhaTable, lhaVersion, londonBrmas, overLha, rateFor, sizeWords } from './lha';
import type { LhaSize, LhaTable, PropertyForLha } from './lha';
import { feeFrom, fromHousingOfficer, rentOf, usualFee } from './money';
import { providerFor } from './requests';
import { benefitCapOf, benefitsOf, councilOf, effectiveTier, isStaleReferral, isWorking, sharedRateExempt } from './search';
import { geoVersion, minutesToAnchor } from './geo';
import { areNeighbours, BOROUGHS, LONDON_BOROUGHS, placesInCouncilBox } from './london';
import { councilByName, councilOfProperty } from './councilPlaces';
import type { Council } from '../data/councils';
import { activeSettings } from './settings';
import { money } from './format';
import { todayIso } from './calls';
import { buildingOf, sameBuilding, turnedDown } from './buildings';
import { floorWords } from './propertyChecks';
import { shortAddress, isLive } from './progress';

export type RuleProperty = PropertyLike & {
  id?: string;
  accommodation_type?: Property['accommodation_type'];
  suitable_for?: string[] | null;
  provider_id?: string | null;
  source_tag?: string | null;
} & Partial<Pick<Property, 'created_at' | 'availability_confirmed_at' | 'has_media' | 'media_url' | 'photo_urls' | 'photo_count' | 'female_only'
  | 'landlord_criteria' | 'bills_status' | 'bills' | 'bills_included' | 'not_ready_at' | 'not_ready_note'>>;

export type Hidden = 'turned_down' | 'stairs' | 'wants_1bed' | 'one_room' | 'household' | 'size' | 'kind' | 'suits' | 'female_only' | 'landlord_criteria'
  | 'outside_london' | 'too_far' | 'over_cap' | ScoreStop;
export const HIDDEN_WORDS: Record<Hidden, string> = {
  turned_down: 'in a building they turned down', stairs: 'upstairs with no lift',
  wants_1bed: 'a studio or room, they asked for a bedroom', one_room: 'a studio or room, two or more adults',
  household: 'who is moving in not recorded', size: 'too small', too_big: 'bigger than they need', shared: 'shared, they want their own', kind: 'shared, not for their household',
  suits: 'marked for other clients', female_only: 'not women only', landlord_criteria: "outside the landlord's rules",
  area: 'outside the areas they want', outside_london: 'outside London', too_far: 'too far from who they must live near',
  over_lha: 'over their LHA', over_cap: 'over what the benefit cap leaves', over_budget: 'over their budget', unsure: 'not enough known to say',
};
/** Each rule as a button to let it go. */
export const RULE_LABEL: Record<Hidden, string> = {
  over_lha: 'Over their LHA', over_cap: 'Over the benefit cap', over_budget: 'Over their budget', area: 'Other areas', outside_london: 'Outside London', too_far: 'Too far away',
  size: 'Too small', too_big: 'Bigger than they need', wants_1bed: 'Smaller than they asked', one_room: 'One room for two adults', household: 'Household not recorded',
  shared: 'Shared kitchen or bathroom', kind: 'Shared, for a couple or family', stairs: 'Upstairs, no lift', suits: 'Marked for other clients',
  female_only: 'Not women only', landlord_criteria: "Landlord's rules", turned_down: 'Buildings they turned down', unsure: 'Not enough known',
};
/** A rule in the way of a home and a client, and why in a few words. */
export interface Stop { rule: Hidden; why: string }

export interface Warning { tone: 'red' | 'amber'; words: string }
export interface RuleOptions {
  /** show properties over the client's LHA, with a red warning (My settings `showOverLha` as standard) */
  showOverLha?: boolean;
  /** show properties outside Greater London to London officers' clients, with an amber warning */
  showOutsideLondon?: boolean;
  providers?: Provider[];
  schemes?: CouncilScheme[];
  receivables?: Array<Pick<Receivable, 'applicant_id' | 'kind' | 'status' | 'amount'>>;
  /** let every rule go, and say which were in the way (`stops`): for back-ups and what comes close, never for a list of fits */
  everything?: boolean;
  /** every client's deals: a building they turned down is not offered again */
  deals?: RuleDeal[];
  today?: string;
}
export type RuleDeal = Pick<Deal, 'applicant_id' | 'property_id' | 'address' | 'status' | 'fell_through_reason'> & Partial<Pick<Deal, 'viewing_outcome'>>;

export interface LhaFit {
  brma: string;
  size: LhaSize;
  rate: number;
  rent: number;
  /** rent minus rate: positive is over */
  gap: number;
  /** true when the rate is the client's own (their size), false when it is the property's size (the client's not known) */
  theirs: boolean;
  /** the most they said they can add each month (0030), and whether the gap is within it */
  topUp: number;
  withinTopUp: boolean;
  /** when what they can add comes from the budget they gave, not a recorded top-up: that budget */
  budget: number | null;
}

export interface RuleResult {
  hidden: Hidden | null; why: string | null; warnings: Warning[]; lha: LhaFit | null;
  /** about how many minutes from who or what they must live near, when both places are known */
  travel: number | null;
  /** with `everything`: each rule that was in the way */
  stops: Stop[];
}

// ── Where a client wants to be, as LHA areas ───────────────────────

interface Targets { brmas: Set<string> | null; how: 'asked' | 'london' | 'council' | null }
const targetCache = new WeakMap<Applicant, { table: LhaTable; targets: Targets }>();

/** A council's LHA areas and those next door. */
function nearCouncil(council: string): Set<string> {
  const near = new Set<string>(brmasOfBorough(council));
  for (const b of BOROUGHS) if (areNeighbours(council, b)) for (const x of brmasOfBorough(b)) near.add(x);
  return near;
}

/** The LHA areas a client can be placed in, or null when they are not held to any. */
export function targetsOf(a: Applicant): Targets {
  const table = lhaTable();
  const hit = targetCache.get(a);
  if (hit && hit.table === table) return hit.targets;
  const need = clientNeeds(a);
  const box = placesInCouncilBox(a.council || a.referring_borough);
  const text = [a.notes, a.requirements, a.postcode_area, box].filter(Boolean).join('\n');
  let targets: Targets = { brmas: null, how: null };
  if (!need.flexible && !need.openToOthers && !need.outOfArea) {
    const asked = new Set<string>();
    for (const d of need.wantedDistricts) { const b = brmaOfDistrict(d); if (b) asked.add(b); }
    for (const b of need.wantedBoroughs.keys()) for (const x of brmasOfBorough(b)) asked.add(x);
    if (asked.size) {
      // places written in the council box: their council and next door still count, as they did
      if (need.boxed && need.councilBorough) for (const x of nearCouncil(need.councilBorough)) asked.add(x);
      targets = { brmas: asked, how: 'asked' };
    }
    else if (/\blondon\b/i.test(text)) targets = { brmas: new Set(londonBrmas()), how: 'london' };
    else if (need.councilBorough) {
      targets = { brmas: nearCouncil(need.councilBorough), how: 'council' };
    }
    // nobody has said where: anywhere in London, and each home still says the area is to be asked
    else if (!a.postcode_area?.trim() && !a.council?.trim() && !a.referring_borough?.trim() && !need.askNames.length) targets = { brmas: new Set(londonBrmas()), how: 'london' };
  }
  targetCache.set(a, { table, targets });
  return targets;
}

// each client's deals, worked out once per list of deals
const dealsCache = new WeakMap<RuleDeal[], Map<string, RuleDeal[]>>();
function dealsOf(all: RuleDeal[], applicantId: string): RuleDeal[] {
  let by = dealsCache.get(all);
  if (!by) {
    by = new Map();
    for (const d of all) by.set(d.applicant_id, [...(by.get(d.applicant_id) ?? []), d]);
    dealsCache.set(all, by);
  }
  return by.get(applicantId) ?? [];
}

/** The deal at this building the client turned down, unless they are going for this very place now. */
export function turnedDownHere(p: RuleProperty, a: Pick<Applicant, 'id'>, deals: RuleDeal[] | undefined): RuleDeal | null {
  if (!deals?.length) return null;
  const mine = dealsOf(deals, a.id);
  if (!mine.length) return null;
  const isThis = (d: RuleDeal) => (p.id && d.property_id === p.id) || d.address.trim().toLowerCase() === p.address_line.trim().toLowerCase();
  if (mine.some((d) => isThis(d) && isLive(d) && !turnedDown(d))) return null;
  const here = buildingOf(p.address_line, p.postcode);
  return mine.find((d) => turnedDown(d) && (isThis(d) || sameBuilding(buildingOf(d.address), here))) ?? null;
}

const sizeRank = (s: LhaSize) => (s === 'shared' ? 0 : s);
const round2 = (n: number) => Math.round(n * 100) / 100;
const londonOfficer = (a: Applicant) => {
  const c = councilOf(a);
  return fromHousingOfficer(a) && c !== null && LONDON_BOROUGHS.has(c);
};

/** Whether the rules let a property go to a client, and the warnings it carries if they do. */
export function rulesFor(p: RuleProperty, a: Applicant, opts: RuleOptions = {}): RuleResult {
  const s = activeSettings();
  const showOverLha = opts.showOverLha ?? s.showOverLha;
  const showOutsideLondon = opts.showOutsideLondon ?? s.showOutsideLondon;
  const facts = rateOf(a, opts.today ?? todayIso());
  const rt = facts.rateType.value;
  const warnings: Warning[] = [];
  const need = clientNeeds(a);
  let travel: number | null = null;
  const stops: Stop[] = [];
  // hidden, or with everything wanted only noted, and on to the next rule
  const hide = (hidden: Hidden, why: string, lha: LhaFit | null = null): RuleResult | null => {
    if (!opts.everything) return { hidden, why, warnings, lha, travel, stops };
    stops.push({ rule: hidden, why });
    return null;
  };
  let out: RuleResult | null;

  // a building they turned down: nothing else there
  const no = turnedDownHere(p, a, opts.deals);
  if (no && (out = hide('turned_down', `Turned down ${shortAddress(no.address)}${no.fell_through_reason ? ` (${no.fell_through_reason})` : ''}: same building`))) return out;
  // a single person who asked for a bedroom is not offered a room; a studio goes with a 1 bed (both paid at the 1 bed
  // rate) unless they said no to one, but not with 2 beds or more
  const place = placeFacts(p);
  const household = facts.household.value;
  if (household !== 'family' && need.beds?.asked && need.beds.min >= 1 && (place.kind === 'room' || place.kind === 'studio' || place.beds === 0)
    && (place.kind === 'room' || need.noStudio || need.beds.min > 1)
    && (out = hide('wants_1bed', `${place.kind === 'room' ? 'A room' : 'A studio'}: they asked for a ${need.beds.min} bed`))) return out;
  // two or more adults moving in: never a studio or a room, whatever they asked for
  const adults = facts.adults.value;
  if (adults !== null && adults > 1 && (place.kind === 'room' || place.kind === 'studio' || place.beds === 0)
    && (out = hide('one_room', `${place.kind === 'room' ? 'A room' : 'A studio'}: ${adults} adults moving in`))) return out;

  // a family home (2 bedrooms or more) needs a household that fits it: not known, ask before offering it
  if (household === null && (place.beds ?? 0) >= 2
    && (out = hide('household', `${place.beds} bed: who is moving in is not recorded, so it is not known they qualify`))) return out;
  // size: a family is never offered fewer bedrooms than they asked for (or, not asked, than their household needs);
  // fewer than their LHA pays for is offered, with a check that they are happy to share
  const own = lhaSizeOf(p);
  if (rt === 'families' && own !== null) {
    const least = need.beds?.min ?? need.paid?.min ?? null;
    const has = own === 'shared' ? 0 : (place.beds ?? own);
    const small = least !== null && has < least;
    if (small && (out = hide('size', `${own === 'shared' ? 'A room' : `${has} bed`}: they need ${least} ${least === 1 ? 'bedroom' : 'bedrooms'}`))) return out;
    if (!small && facts.size.value && sizeRank(own) < sizeRank(facts.size.value)) {
      warnings.push({ tone: 'amber', words: `Paid the ${sizeWords(facts.size.value)} rate, this has ${has} ${has === 1 ? 'bedroom' : 'bedrooms'}: check they are happy to share` });
    }
  }
  // kind of place
  const kind = accommodationOf(p);
  if (kind && kind.type !== 'self_contained' && (rt === 'couples' || rt === 'families')
    && (out = hide('kind', `${kind.type === 'hmo_room' ? 'An HMO room' : 'A shared kitchen'} is not for a ${rt === 'couples' ? 'couple' : 'family'}`))) return out;
  const suits = (p.suitable_for ?? []).filter(Boolean);
  // a single on PIP whose age is not known is paid the 1 bed rate either way: 35 plus or exempt both suit them
  const theirTags: string[] = rt === 'sar_exempt' && sharedRateExempt(a) && !facts.ageBand.value ? ['sar_exempt', 'uc_35_plus'] : rt ? [rt] : [];
  if (suits.length && theirTags.length && !theirTags.some((x) => suits.includes(x)) && (out = hide('suits', 'Marked as suiting other clients'))) return out;

  // stairs: an upper floor with no lift recorded is no good to someone who needs step-free. A place whose floor nobody has
  // said is offered with a check to make first: hiding those left them with nothing, as hardly any have it recorded
  if (need.needsStepFree) {
    const access = accessOf(p);
    if (access === 'stairs' && (out = hide('stairs', `${floorWords(floorOf(p), p.lift)}${p.lift === false ? '' : ', no lift recorded'}: they need ground floor or step-free`))) return out;
    if (access === 'unknown') warnings.push({ tone: 'amber', words: 'Floor not known: ask first, they need ground floor or a lift' });
  }

  // women only: a client who needs it is only offered a women-only place
  if (a.female_only === true && p.female_only !== true && (out = hide('female_only', 'Not a women-only place: they need one'))) return out;
  if (p.female_only === true && a.female_only !== true) warnings.push({ tone: 'amber', words: 'Women only: check it suits them' });

  // the landlord's own rules: the ages and benefits they take
  const rules = landlordFit(p, a, facts);
  if (rules.no && (out = hide('landlord_criteria', rules.no))) return out;
  if (rules.check) warnings.push({ tone: 'amber', words: rules.check });

  // area
  const check = lhaCheck(p);
  const t = targetsOf(a);
  if (t.brmas && check && !t.brmas.has(check.area.brma) && (out = hide('area', `In ${check.area.brma}, not an area they want`))) return out;
  if (t.brmas && !check) warnings.push({ tone: 'amber', words: 'LHA area not known: check it is where they want' });

  // out of London for a London officer's client
  if (londonOfficer(a) && inGreaterLondon(p) === false) {
    if (!showOutsideLondon) { if ((out = hide('outside_london', 'Outside Greater London: not offered to London officers'))) return out; }
    else warnings.push({ tone: 'amber', words: 'Outside Greater London: not offered to London officers as standard' });
  }

  // who or what they must live near: too far is hidden, the rest are ranked by how near
  if (a.anchor || a.anchor_postcode) {
    travel = minutesToAnchor(a, p);
    if (travel !== null && a.max_travel_mins && travel > a.max_travel_mins
      && (out = hide('too_far', `About ${travel} minutes from ${anchorWords(a)}: they said ${a.max_travel_mins} at most`))) return out;
  }

  // LHA: the rate they are paid in this area, for their size (the property's size when theirs is not known)
  const lha = lhaFitOf(p, a, facts);
  if (lha) {
    const { size, rate, topUp } = lha;
    // over their LHA by more than they can top up
    if (overLha(lha.gap) && !lha.withinTopUp) {
      const words = `${money(lha.gap)} over ${lha.theirs ? 'their' : 'the'} ${sizeWords(size)} LHA (${money(rate)})${topUp > 0 ? `, more than their ${money(topUp)} top-up` : ''}`;
      // on UC alone the limit is their LHA (Team settings): never shown over it, whatever the switch says
      if (need.capFollowsLha || !showOverLha) { if ((out = hide('over_lha', need.capFollowsLha ? `${words}, on UC alone` : words, lha))) return out; }
      else warnings.unshift({ tone: 'red', words });
    } else if (lha.withinTopUp && lha.budget !== null) {
      warnings.push({ tone: 'amber', words: `Check they can pay ${money(lha.gap)} a month on top of their LHA` });
    }
    if (!lha.theirs && (facts.household.value === 'single' || facts.household.value === 'other') && !facts.ageBand.value) {
      warnings.push({ tone: 'amber', words: 'Age not known: ask it, it sets their LHA' });
    }
  }

  // the benefit cap: the limit in Team settings, however high the LHA is there. Never shown over it, whatever the switch
  // says. Not recorded, it is a question to ask first, never a reason to hide a home
  const cap = capFitOf(p, a, facts);
  if (cap && cap.over > 0 && cap.known
    && (out = hide('over_cap', `${money(cap.rent)}: the benefit cap applies, so up to ${money(cap.limit)}${cap.topUp > 0 ? ` and their ${money(cap.topUp)} top-up` : ''}`, lha))) return out;
  if (cap?.known) warnings.push({ tone: 'amber', words: 'The benefit cap applies: check the rent is covered' });
  else if (cap && cap.over > 0) warnings.push({ tone: 'amber', words: `Ask if the benefit cap applies: if it does, this is ${money(cap.over)} over their limit` });

  // held back by hand (0025, refinement item 6): still listed, so nobody is surprised, but never sent until marked ready
  if (p.not_ready_at) warnings.unshift({ tone: 'red', words: `Not ready to send${p.not_ready_note?.trim() ? `: ${p.not_ready_note.trim()}` : ''}` });
  // still free? a property not confirmed in the last 7 days is checked before it is offered (0031)
  const stale = staleAvailability(p, opts.today ?? todayIso());
  if (stale) warnings.unshift({ tone: 'red', words: stale });
  // its LHA rests on which area it is in: say so while nobody is sure
  if (areaUnsure(p)) warnings.push({ tone: 'amber', words: areaUnsure(p)! });
  // photos or a video to send with it (0032)
  if (!hasMedia(p) && ('has_media' in p || 'photo_urls' in p)) warnings.push({ tone: 'amber', words: 'No photos or video: get them before sending' });
  return { hidden: null, why: null, warnings, lha, travel, stops };
}

/** "LHA area not certain: it could be Outer South London or Outer South West London", while nobody has settled it. */
export function areaUnsure(p: PropertyForLha): string | null {
  const d = areaDoubt(p);
  if (!d || d.kind === 'missing') return null;
  return d.kind === 'open' && d.options.length > 1 && /^It could be/.test(d.why) ? `LHA area not certain: it could be ${d.options.join(' or ')}` : `LHA area not certain: ${d.using} is Keel's estimate`;
}

/** Whether a warning is about the home itself (not confirmed, no photos, its LHA area, held back) rather than this client: the home says
 *  those once, so they are not repeated on every client under it. */
export const aboutTheHome = (w: Warning, p: RuleProperty, today = todayIso()): boolean =>
  w.words === staleAvailability(p, today) || w.words.startsWith('No photos or video') || w.words.startsWith('LHA area not certain') || w.words.startsWith('Not ready to send');

// ── Helpers for the rules ──────────────────────────────────────────

/** The client's LHA against a property's rent: the rate they are paid in its LHA area for their size (the property's
 *  size when theirs is not known), how far under or over, and whether over is within the top-up they can pay. */
export function lhaFitOf(p: PropertyForLha, a: Applicant, facts = rateOf(a)): LhaFit | null {
  const check = lhaCheck(p);
  if (!check || check.rent === null) return null;
  const theirs = facts.size.value ? rateFor(check.area.brma, facts.size.value) : null;
  const size = theirs !== null ? facts.size.value! : check.size;
  const rate = theirs ?? check.rate;
  // what they can add: the top-up they said, else what their budget leaves over the LHA when they have more than UC
  const reach = clientNeeds(a).budgetReach;
  const topUp = Math.max(0, a.max_top_up ?? (reach !== null ? round2(reach - rate) : 0));
  const gap = round2(check.rent - rate);
  const withinTopUp = overLha(gap) && gap <= topUp;
  return { brma: check.area.brma, size, rate, rent: check.rent, gap, theirs: theirs !== null, topUp, withinTopUp, budget: withinTopUp ? reach : null };
}

export interface CapFit {
  /** the cap is recorded as applying; false when it is not known for a client on UC alone */
  known: boolean;
  rent: number;
  /** the most a capped client's rent can be (Team settings `cappedRent`) */
  limit: number;
  /** what they said they can add on top */
  topUp: number;
  /** the rent over the limit and that top-up; 0 when it is within them */
  over: number;
}

/** A home's rent against the benefit cap. Null when the cap does not apply to them, there is no limit set, or the rent is
 *  not known. */
export function capFitOf(p: PropertyForLha, a: Applicant, facts = rateOf(a)): CapFit | null {
  const status = benefitCapOf(a).status;
  const known = status === 'capped';
  // not recorded: only someone on UC alone could be capped, and only once the answer can be recorded (0023)
  if (!known && (status !== null || !('benefit_cap' in a) || !benefitsOf(a).some((b) => b.key === 'uc') || isWorking(a))) return null;
  const limit = cappedRentFor(facts.household.value);
  const rent = lhaCheck(p)?.rent ?? p.rent_pcm ?? null;
  if (limit === null || rent === null) return null;
  const reach = clientNeeds(a).budgetReach;
  const topUp = Math.max(0, a.max_top_up ?? (reach !== null ? round2(reach - limit) : 0));
  return { known, rent, limit, topUp, over: Math.max(0, round2(rent - limit - topUp)) };
}

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to.slice(0, 10)}T12:00:00Z`) - Date.parse(`${from.slice(0, 10)}T12:00:00Z`)) / 86_400_000);

/** "Check still available (last confirmed 12 days ago)" when a property was last confirmed free (or added) over 7
 *  days ago; null when it is recent, or before 0031 is run. */
export function staleAvailability(p: RuleProperty, today = todayIso()): string | null {
  if (!('availability_confirmed_at' in p)) return null;
  const since = p.availability_confirmed_at ?? p.created_at ?? null;
  if (!since) return null;
  const days = daysBetween(since, today);
  if (days <= 7) return null;
  return p.availability_confirmed_at ? `Check still available (last confirmed ${days} days ago)` : `Check still available (not confirmed since it was added ${days} days ago)`;
}

/** Photos or a video are in hand to send: marked so (0032), or photo links or a count recorded. */
export const hasMedia = (p: RuleProperty) =>
  p.has_media === true || (p.photo_count ?? 0) > 0 || (p.photo_urls ?? []).some((x) => x?.trim()) || !!p.media_url?.trim();

/** An exempt (supported) housing association place: said in its type, notes or the list it came from. */
export const isExemptHa = (p: RuleProperty) => /\bexempt\b|\bhousing\s+association\b|\bsupported\s+(?:exempt\s+)?(?:housing|accommodation)\b/i
  .test(`${p.property_type ?? ''} ${p.notes ?? ''} ${p.source_tag ?? ''}`);

/** The benefits and work a client has, in the words a landlord's rules use: uc, pip, lcwra, hb, esa, working. */
export function clientIncomes(a: Applicant): string[] {
  const out = benefitsOf(a).map((b) => b.key as string);
  if (/\besa\b|employment and support allowance/i.test(a.benefit_type ?? '')) out.push('esa');
  if (isWorking(a)) out.push('working');
  return out;
}

export const INCOME_WORDS: Record<string, string> = { uc: 'UC', pip: 'PIP', lcwra: 'LCWRA', hb: 'housing benefit', esa: 'ESA', working: 'working' };
const orWords = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}` : xs[0] ?? '');

/** Whether a client is within the landlord's rules (0035): `no` hides it with why, `check` is an amber to check. */
export function landlordFit(p: RuleProperty, a: Applicant, facts = rateOf(a)): { no: string | null; check: string | null } {
  const lc = p.landlord_criteria;
  if (!lc) return { no: null, check: null };
  const checks: string[] = [];
  const min = lc.min_age ?? null, max = lc.max_age ?? null;
  if (min !== null || max !== null) {
    const range = min !== null && max !== null ? `ages ${min} to ${max}` : min !== null ? `${min} and over` : `up to ${max}`;
    const age = facts.age.value, band = facts.ageBand.value;
    if (age !== null) {
      if ((min !== null && age < min) || (max !== null && age > max)) return { no: `The landlord takes ${range}: they are ${age}`, check: null };
    } else if (band === 'under_35' && min !== null && min >= 35) return { no: `The landlord takes ${range}: they are under 35`, check: null };
    else if (band === '35_plus' && max !== null && max < 35) return { no: `The landlord takes ${range}: they are 35 or over`, check: null };
    else checks.push(`The landlord takes ${range}: check their age`);
  }
  const takes = (lc.benefits ?? []).filter(Boolean);
  if (takes.length) {
    const theirs = clientIncomes(a);
    const words = orWords(takes.map((x) => INCOME_WORDS[x] ?? x));
    if (theirs.length && !theirs.some((x) => takes.includes(x))) return { no: `The landlord takes ${words}: they are on ${orWords(theirs.map((x) => INCOME_WORDS[x] ?? x)).replace(/ or /, ' and ')}`, check: null };
    if (!theirs.length) checks.push(`The landlord takes ${words}: check their benefits`);
  }
  return { no: null, check: checks.length ? checks.join('. ') : null };
}

/** Who or what a client must live near, in a few words: "mum", "Northwick Park Hospital", else its postcode. */
export function anchorWords(a: Pick<Applicant, 'anchor' | 'anchor_postcode'>): string {
  const w = (a.anchor ?? '').replace(/\s*\([^)]*\)/g, '').split(/[,.;]|\s+(?:as|because|so|who|where)\s+/i)[0].trim();
  const short = w.split(/\s+/).slice(0, 4).join(' ');
  if (!short) return a.anchor_postcode?.trim() || 'where they must be';
  // everyday words read in the middle of a line ("about 20 min from mum"); names keep their capitals
  return /^(Mum|Mother|Dad|Father|Family|Parents?|Sister|Brother|Nan|Gran|Work|Job|School|College|Uni|University|Children|Kids|The|Their|Her|His)\b/.test(short)
    ? short.charAt(0).toLowerCase() + short.slice(1) : short;
}

// ── What Keel could expect ─────────────────────────────────────────

export interface Income {
  fee: number | null;
  incentive: number | null;
  /** the incentive is the most the council's scheme pays, not an agreed amount */
  upTo: boolean;
  /** an officer referral with no amount known yet */
  likely: boolean;
  total: number | null;
  words: string | null;
}

export function incomeFor(p: RuleProperty, a: Applicant, opts: RuleOptions = {}): Income {
  const provider = opts.providers ? providerFor(p, opts.providers) : null;
  const usual = usualFee(provider?.rules);
  const fee = usual ? feeFrom(usual.basis, usual.rate, rentOf({ ...p, lha_area: p.lha_area ?? null })) : null;
  const onFile = (opts.receivables ?? []).filter((r) => r.applicant_id === a.id && r.kind === 'incentive' && r.status !== 'declined' && r.amount != null)
    .sort((x, y) => (y.amount ?? 0) - (x.amount ?? 0))[0];
  const council = councilOf(a);
  const scheme = council ? (opts.schemes ?? []).find((x) => boroughOf({ council: x.council }) === council && (x.max_incentive ?? 0) > 0) : undefined;
  let incentive: number | null = null, upTo = false, likely = false;
  if (onFile) incentive = onFile.amount;
  else if (scheme) { incentive = scheme.max_incentive; upTo = true; }
  else if (fromHousingOfficer(a)) likely = true;
  const total = fee !== null || incentive !== null ? (fee ?? 0) + (incentive ?? 0) : null;
  const parts = [
    incentive !== null ? `${upTo ? 'up to ' : ''}${money(incentive)} incentive` : likely ? 'incentive likely' : null,
    fee !== null ? `${money(fee)} fee` : null,
  ].filter(Boolean);
  return { fee, incentive, upTo, likely, total, words: parts.length ? parts.join(' + ') : null };
}

export const withIncentive = (i: Income) => i.incentive !== null || i.likely;

/** Over the LHA they are paid there, beyond any top-up they said they can pay: shown only as a back-up or with Show over LHA, never
 *  recommended, and listed after everyone who fits. */
export const overTheirLha = (m: Pick<RuledMatch, 'lha'>) => !!m.lha && overLha(m.lha.gap) && !m.lha.withinTopUp;

// ── Matches with the rules applied ─────────────────────────────────

export interface RuledMatch extends Match {
  warnings: Warning[];
  lha: LhaFit | null;
  income: Income;
  incentive: boolean;
  /** why it fits, in one line: "Asked for Harrow · 1 bed suits single · £20 under their 1 bed LHA" */
  line: string;
  /** about how many minutes from who or what they must live near, when known */
  travel: number | null;
  /** with every rule let go (`backups`): what is in the way, none for a match that fits */
  stops: Stop[];
  /** where it sits on the client's list (B10): kind of place, exempt housing association, nearness, photos, LHA room */
  order: number[];
}

const LHA_TALK = /their LHA|At their LHA/;

function lineFor(m: Match, lha: LhaFit | null, near: string | null): string {
  const area = m.reasons.find((x) => /^(Asked for|Wants|Registered with|Open to any)|next door/.test(x));
  const size = m.reasons.find((x) => / suits /.test(x));
  const whose = lha?.theirs ? 'their' : 'the';
  // over the LHA is said by its red warning, not here; within their top-up it is said here
  const money_ = lha ? (lha.withinTopUp ? `${money(lha.gap)} over LHA, within their ${lha.budget !== null ? `${money(lha.budget)} budget` : `${money(lha.topUp)} top-up`}`
    : overLha(lha.gap) ? null : Math.abs(lha.gap) < 1 ? `at ${whose} ${sizeWords(lha.size)} LHA`
    : `${money(-lha.gap)} under ${whose} ${sizeWords(lha.size)} LHA`) : m.reasons.find((x) => /within|limit|rent, on benefits|open to/.test(x));
  const parts = [area, near, size].filter(Boolean).map((x) => brief(x!));
  if (money_) parts.push(lha?.withinTopUp ? money_ : brief(money_));
  return parts.length ? parts.join(' · ') : brief(m.reasons[0] ?? 'Could suit them');
}

// how directly the area fits, from the match's reasons: asked for there, their borough or region, their council, next door
const areaRank = (reasons: string[]) => {
  const r = reasons.find((x) => /^(Asked for|Wants|Registered with|Open to any)|next door|just outside/.test(x)) ?? '';
  if (/next door|just outside/.test(r)) return 3;
  if (/^Asked for [^,(]+$/.test(r)) return 0;
  if (/^Asked for|^Wants/.test(r)) return 1;
  if (/^Registered with/.test(r)) return 2;
  return 4;
};

// Somewhere they did not ask for (temporary accommodation, open to other areas): how far its council is from the nearest
// one they want, or their own, in steps of 4 km. So a client who wants Newham sees Lewisham before Enfield or Luton.
const wantedPlaces = new WeakMap<object, Council[]>();
const councilSpots = new WeakMap<RuleProperty, Council | null>();
function elsewhereRank(p: RuleProperty, a: Applicant): number {
  const need = clientNeeds(a);
  let from = wantedPlaces.get(need);
  if (!from) {
    from = [...need.wantedBoroughs.keys(), ...(need.councilBorough ? [need.councilBorough] : [])].map(councilByName).filter((c): c is Council => c !== null);
    wantedPlaces.set(need, from);
  }
  if (!from.length) return 0;
  let to = councilSpots.get(p);
  if (to === undefined) { to = councilOfProperty({ borough: p.borough, postcode: p.postcode, address_line: p.address_line, area: p.area }); councilSpots.set(p, to); }
  if (!to) return 9;
  const at = to;
  const km = Math.min(...from.map((c) => Math.hypot((c.lat - at.lat) * 111.2, (c.lng - at.lng) * 69.3)));
  return Math.min(9, Math.floor(km / 4));
}

/** More than this over their LHA is a lot to find each month, whatever budget they gave: last among what they can pay, and
 *  never "comes close". */
const STRETCH = 400;
/** More than this over what the benefit cap leaves them never "comes close": a council seldom covers more. */
const CAP_STRETCH = 250;

/** Where a property sits on a client's list, compared key by key (refinement item 2, then B10): affordable first
 *  (within the LHA they are paid there, their top-up or their budget, a stretch after the rest); a known size, when they asked for one; for step-free clients, a
 *  known way in; nearest to who or what they must live near (in 10-minute steps), else the most direct area (asked for, their borough, their council,
 *  next door, then elsewhere, nearest first); self-contained,
 *  then en-suite, then a room; for PIP and ESA clients, exempt housing association places first; photos or video in
 *  hand; then the most room under their LHA. */
export function placeOrder(p: RuleProperty, a: Applicant, reasons: string[], lha: LhaFit | null, travel: number | null): number[] {
  const f = placeFacts(p);
  const afford = !lha || !overLha(lha.gap) ? 0 : !lha.withinTopUp ? 2 : lha.budget !== null && lha.gap > STRETCH ? 1 : 0;
  const kind = f.ensuite ? 1 : f.kind === 'room' || f.shared ? 2 : 0;
  const pipOrEsa = clientIncomes(a).some((x) => x === 'pip' || x === 'esa');
  const exempt = pipOrEsa && !isExemptHa(p) ? 1 : 0;
  const area = areaRank(reasons);
  const near = travel !== null ? Math.floor(travel / 10) : 20 + area + (area === 4 ? elsewhereRank(p, a) : 0);
  const need = clientNeeds(a);
  // the size they asked for, then a studio beside a 1 bed, then an en-suite one, then one nobody has recorded the size of
  const size = !need.beds?.asked ? 0 : f.beds == null ? 3 : f.beds === 0 && need.beds.min === 1 ? (f.shared ? 2 : 1) : 0;
  const wayIn = need.needsStepFree && accessOf(p) !== 'step_free' ? 1 : 0;
  return [afford, size, wayIn, near, kind, exempt, hasMedia(p) ? 0 : 1, lha ? lha.gap : 0];
}

const byOrder = (x: number[], y: number[]) => {
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
};

type Ruled = { match: RuledMatch | null; hidden: Hidden | null; why: string | null };

// Every pair is kept once worked out, until something it rests on changes: the property or client (a new copy when
// either is edited), the deals, providers, schemes, receivables, the switches, the day, the settings or the LHA rates.
// So moving between pages, or opening a property again, does not work every match out afresh.
const pairCache = new WeakMap<RuleProperty, WeakMap<Applicant, { sig: unknown[]; result: Ruled }>>();
const signature = (opts: RuleOptions): unknown[] => [
  opts.deals, opts.providers, opts.schemes, opts.receivables, opts.showOverLha, opts.showOutsideLondon, opts.everything, opts.today ?? todayIso(),
  activeSettings(), lhaTable(), lhaVersion(), geoVersion(),
];
const sameSig = (x: unknown[], y: unknown[]) => x.length === y.length && x.every((v, i) => v === y[i]);

/** A property and a client with the rules applied: the match (or null) and, when the rules hid it, why. */
export function ruledMatch(p: RuleProperty, a: Applicant, opts: RuleOptions = {}): Ruled {
  const sig = signature(opts);
  let byClient = pairCache.get(p);
  const hit = byClient?.get(a);
  if (hit && sameSig(hit.sig, sig)) return hit.result;
  const result = ruledMatchNow(p, a, opts);
  if (!byClient) { byClient = new WeakMap(); pairCache.set(p, byClient); }
  byClient.set(a, { sig, result });
  return result;
}

function ruledMatchNow(p: RuleProperty, a: Applicant, opts: RuleOptions): Ruled {
  const any = opts.everything ? scoreAnyway(p, a) : null;
  const m = opts.everything ? any?.match : scoreMatch(p, a);
  if (!m) return { match: null, hidden: null, why: null };
  const r = rulesFor(p, a, opts);
  if (r.hidden) return { match: null, hidden: r.hidden, why: r.why };
  const income = incomeFor(p, a, opts);
  const near = r.travel !== null ? `about ${r.travel} min from ${anchorWords(a)}` : null;
  // never Strong while nobody knows whether they can get in
  const strength = m.strength === 'strong' && clientNeeds(a).needsStepFree && accessOf(p) === 'unknown' ? 'good' : m.strength;
  const match: RuledMatch = {
    ...m, strength,
    // the LHA is judged here, at the rate they are actually paid
    reasons: m.reasons.filter((x) => !LHA_TALK.test(x)),
    cautions: m.cautions.filter((x) => !LHA_TALK.test(x) && !/^Needs (?:ground floor|step-free)/.test(x)),
    warnings: r.warnings, lha: r.lha, income, incentive: withIncentive(income), line: lineFor(m, r.lha, near),
    stops: any ? [...r.stops, ...any.stops.filter((s) => !r.stops.some((x) => x.rule === s.rule))] : [], travel: r.travel, order: placeOrder(p, a, m.reasons, r.lha, r.travel),
  };
  return { match, hidden: null, why: null };
}

const RANK: Record<Strength, number> = { strong: 0, good: 1, possible: 2 };
const shown = (m: Match) => m.strength !== 'possible' || activeSettings().showPossibleMatches;
/** Where a match sits in a list: Good and Strong first, then Possible, then a Possible whose referral has gone old
 *  (Team settings `staleReferralDays`): an old referral only keeps its place when it is a good match. */
export const sinkOf = (m: Pick<Match, 'strength' | 'applicant'>, now = new Date()) =>
  m.strength !== 'possible' ? 0 : isStaleReferral(m.applicant, now) ? 2 : 1;
const looser = (m: Match) => sinkOf(m);

export interface RuledPropertyMatch<P extends RuleProperty> { property: P; match: RuledMatch }

/** The properties a client can be offered, best first: Good and Strong before Possible, then in the order of
 *  `placeOrder` (B10), then the biggest income and the highest score. */
export function matchesForApplicant<P extends RuleProperty>(a: Applicant, properties: P[], opts: RuleOptions = {}): RuledPropertyMatch<P>[] {
  // in temporary accommodation or homeless tonight, an out-of-borough place is not sunk below the rest: affordability
  // and travel come first, then the borough
  const sink = clientNeeds(a).outOfArea ? () => 0 : (m: Match) => sinkOf(m);
  return properties
    .map((property) => ({ property, match: ruledMatch(property, a, opts).match }))
    .filter((x): x is RuledPropertyMatch<P> => x.match !== null && shown(x.match))
    .sort((x, y) => Number(overTheirLha(x.match)) - Number(overTheirLha(y.match)) || sink(x.match) - sink(y.match) || byOrder(x.match.order, y.match.order) || RANK[x.match.strength] - RANK[y.match.strength]
      || (y.match.income.total ?? 0) - (x.match.income.total ?? 0) || y.match.score - x.match.score);
}

/** What to recommend a client: the best few of their list (`bestFew`, 3 at most), never one marked not ready or over their
 *  LHA. Someone in temporary accommodation or homeless tonight takes a home where there is one, so theirs is made up to
 *  three in the order of the list: affordable, right size, nearest. When every one of them needs money on top of their LHA
 *  (a top-up or their budget), the last gives way to the best home their LHA covers by itself, a studio beside 1 beds, say. */
export function bestForClient<P extends RuleProperty>(a: Applicant, list: RuledPropertyMatch<P>[], most = 3): RuledPropertyMatch<P>[] {
  const ready = list.filter((x) => !x.property.not_ready_at && !overTheirLha(x.match));
  const best = bestFew(ready, (x) => x.match.strength, most);
  const outOfArea = !!clientNeeds(a).outOfArea;
  const known = (x: RuledPropertyMatch<P>) => !best.includes(x) && !x.match.cautions.includes('Size not stated');
  if (best.length < most && outOfArea) best.push(...ready.filter(known).slice(0, most - best.length));
  if (best.length && best.every((x) => x.match.lha && overLha(x.match.lha.gap))) {
    const covered = ready.find((x) => known(x) && x.match.lha && !overLha(x.match.lha.gap) && (outOfArea || x.match.strength !== 'possible'));
    if (covered) best.splice(Math.min(best.length, most - 1), best.length, covered);
  }
  return best;
}

/** Whether a home needs its floor asked about before this client counts on it. */
export const askTheFloor = (p: Partial<PropertyLike> & Pick<PropertyLike, 'address_line'>, a: Applicant) => clientNeeds(a).needsStepFree
  && accessOf({ postcode: null, area: null, borough: null, property_type: null, bedrooms: null, rent_pcm: null, rent_text: null, furnished: null, notes: null, ...p }) === 'unknown';

/** Every home that is held back from a client, whatever the rule, with what is in the way: the fewest things first, then in
 *  the order of their list. `list` is what already fits. */
export function backupsForApplicant<P extends RuleProperty>(a: Applicant, properties: P[], opts: RuleOptions = {}): RuledPropertyMatch<P>[] {
  const all = { ...opts, everything: true };
  return properties.filter((p) => !ruledMatch(p, a, opts).match)
    .map((property) => ({ property, match: ruledMatchNow(property, a, all).match }))
    .filter((x): x is RuledPropertyMatch<P> => x.match !== null)
    .sort((x, y) => x.match.stops.length - y.match.stops.length || byOrder(x.match.order, y.match.order) || y.match.score - x.match.score);
}

/** The clients held back from a home in the same way: the fewest things in the way first, then the best score. */
export function backupsForProperty(p: RuleProperty, applicants: Applicant[], opts: RuleOptions = {}): RuledMatch[] {
  const all = { ...opts, everything: true };
  return applicants.filter((a) => !ruledMatch(p, a, opts).match)
    .map((a) => ruledMatchNow(p, a, all).match)
    .filter((m): m is RuledMatch => m !== null)
    .sort((x, y) => x.stops.length - y.stops.length || looser(x) - looser(y) || y.score - x.score);
}

/** What the page shows once some rules are let go: the back-ups with nothing else in the way; each rule with how many it
 *  holds back (`n`) and how many more letting it go would show now (`adds`), the most first; and how many of those a let-go
 *  rule was holding back still have another in the way. */
export function letGo<T>(items: T[], stopsOf: (t: T) => Stop[], off: ReadonlySet<Hidden>): { shown: T[]; rules: Array<{ rule: Hidden; n: number; adds: number }>; still: number } {
  const n = new Map<Hidden, { n: number; adds: number }>();
  const shown: T[] = [];
  let still = 0;
  for (const t of items) {
    const stops = stopsOf(t);
    const left = stops.filter((s) => !off.has(s.rule));
    for (const s of stops) {
      const r = n.get(s.rule) ?? { n: 0, adds: 0 };
      r.n += 1;
      if (left.length === 1 && left[0].rule === s.rule) r.adds += 1;
      n.set(s.rule, r);
    }
    if (!left.length) shown.push(t);
    else if (left.length < stops.length) still += 1;
  }
  return { shown, still, rules: [...n].map(([rule, c]) => ({ rule, ...c })).sort((x, y) => Number(off.has(y.rule)) - Number(off.has(x.rule)) || y.adds - x.adds || y.n - x.n) };
}

export interface CloseMatch<P extends RuleProperty> { property: P; match: RuledMatch; hidden: Hidden; ask: string }

/** When nothing fits: the few homes with one thing in the way that a question could settle, each with what to ask. Who is
 *  moving in first, then the least over their LHA, then a little over what the benefit cap leaves, then another area.
 *  Never one over the LHA of someone on UC alone. These
 *  are not matches: they are never recommended, counted or sent in one go. */
export function closeMatches<P extends RuleProperty>(a: Applicant, properties: P[], opts: RuleOptions = {}, most = 4): CloseMatch<P>[] {
  const need = clientNeeds(a);
  const order: Hidden[] = ['household', 'over_lha', 'over_cap', 'area'];
  const found: CloseMatch<P>[] = [];
  for (const { property, match } of backupsForApplicant(a, properties, opts)) {
    if (match.stops.length !== 1 || property.not_ready_at) continue;
    const hidden = match.stops[0].rule;
    if (!order.includes(hidden)) continue;
    if (hidden === 'over_lha' && (!match.lha || need.capFollowsLha || match.lha.gap > STRETCH)) continue;
    const cap = hidden === 'over_cap' ? capFitOf(property, a) : null;
    if (hidden === 'over_cap' && (!cap || cap.over > CAP_STRETCH)) continue;
    const rent = match.lha?.rent ?? property.rent_pcm ?? null;
    const ask = cap ? `${money(cap.over)} over what the benefit cap leaves them: ask if the council can help with the rest` : hidden === 'household' ? `${placeFacts(property).beds ?? 2} bed: ask who is moving in`
      : hidden === 'over_lha' ? `${money(match.lha!.gap)} over ${match.lha!.theirs ? 'their' : 'the'} LHA${need.budget && rent !== null && rent <= need.budget
        ? `, within their ${money(need.budget)} budget: ask if they have PIP, LCWRA or work` : ': ask what they can add each month'}`
      : `In ${match.lha?.brma ?? 'another area'}: ask if they would live there`;
    found.push({ property, hidden, ask, match: { ...match, warnings: match.warnings.filter((w) => w.tone === 'red' && !/LHA/.test(w.words)) } });
  }
  found.sort((x, y) => order.indexOf(x.hidden) - order.indexOf(y.hidden) || (x.hidden === 'over_lha' ? (x.match.lha?.gap ?? 0) - (y.match.lha?.gap ?? 0) : 0) || byOrder(x.match.order, y.match.order));
  // no more than two for the same reason, so one question does not crowd out the rest
  return found.filter((x) => found.filter((y) => y.hidden === x.hidden).indexOf(x) < 2).slice(0, most);
}

/** The clients a property can go to: over their LHA last (shown only with the switch), looser fits next, and among
 *  the rest, clients with an incentive first. */
export function matchesForProperty(p: RuleProperty, applicants: Applicant[], opts: RuleOptions = {}): RuledMatch[] {
  return applicants.map((a) => ruledMatch(p, a, opts).match)
    .filter((m): m is RuledMatch => m !== null && shown(m))
    .sort((x, y) => Number(overTheirLha(x)) - Number(overTheirLha(y)) || looser(x) - looser(y) || Number(y.incentive) - Number(x.incentive) || RANK[x.strength] - RANK[y.strength]
      || y.score - x.score || (y.income.total ?? 0) - (x.income.total ?? 0) || effectiveTier(x.applicant) - effectiveTier(y.applicant));
}

export type HiddenCounts = Partial<Record<Hidden, number>> & { total: number };

const count = (hs: Array<Hidden | null>): HiddenCounts => {
  const out: HiddenCounts = { total: 0 };
  for (const h of hs) if (h) { out[h] = (out[h] ?? 0) + 1; out.total += 1; }
  return out;
};

/** How many properties the scores would have offered a client, but the rules hide, and why. */
export const hiddenForApplicant = (a: Applicant, properties: RuleProperty[], opts: RuleOptions = {}) =>
  count(properties.map((p) => ruledMatch(p, a, opts).hidden));

/** How many clients the scores would have offered a property to, but the rules hide, and why. */
export const hiddenForProperty = (p: RuleProperty, applicants: Applicant[], opts: RuleOptions = {}) =>
  count(applicants.map((a) => ruledMatch(p, a, opts).hidden));

/** "2 over their LHA, 1 outside the areas they want" */
export function hiddenWords(c: HiddenCounts): string {
  return (Object.keys(HIDDEN_WORDS) as Hidden[]).filter((k) => c[k]).map((k) => `${c[k]} ${HIDDEN_WORDS[k]}`).join(', ');
}
