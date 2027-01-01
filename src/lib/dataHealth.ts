// Data health (December 2026, DATA-1; the full set of checks 31 December 2026): what is missing or wrong in Keel's records.
//
//   healthChecks  every check with the very records it is about, so its count is the length of its list and nothing else.
//                 Each has a level: costing (stops a match, a send or a payment), slowing, or tidying. Where another page has
//                 the same list, `href` opens it there, and both come from the same function
//   healthScore   out of 100 (HOW_SCORED), and a bar for Clients, Homes, Money, Councils and Keel itself
//   keelFacts     when the LHA rates were loaded, the last website enquiry and the last automatic checks
//   "That's right" is a line on the record's timeline (healthOk.ts), left out here by its `okKey`
//
// Nothing here changes a record: a check may carry a suggestion, and someone presses it. Pure.

import type { Activity, Applicant, Deal, Property, Provider, Receivable } from './types';
import { canonicalBorough } from './london';
import { listHealth } from './councils';
import type { OfficerRecord } from './councils';
import { councilNamed, councilOfEmail, councilOfOfficer } from './councilPlaces';
import type { Placement, PlacementView } from './placements';
import { placementToDo } from './placements';
import { splitsToRecord } from './financesToDo';
import type { ContactGap } from './councilActivity';
import type { DuplicateGroup } from './duplicates';
import { emailsToFix } from './emailsToFix';
import { gapsOf } from './prospects';
import { gapWords } from './clientProfile';
import { isActive, isHoused, isIced, receivedAt, stillToHouse } from './search';
import { areasDisagree, hasNumber, homesToFix, noFloor, noKitchen, noMedia, oddRents, PROPERTY_FIXES, sameAddress, statusClashes } from './propertyHealth';
import type { PropertyFix } from './propertyHealth';
import { daysSinceConfirmed } from './recheck';
import { isOpen, awaitingSignUp } from './money';
import { quietOf } from './buckets';
import { areaDoubt, lhaAreaFor, lhaLooksRounded, lhaSourceWords, lhaTable, lhaVerified, sectorOf } from './lha';
import type { LhaTable } from './lha';
import { sensitiveIn, sensitiveWords } from './sensitive';
import { okKey } from './healthOk';
import { shortAddress } from './progress';
import { waNumber } from './whatsapp';
import { isoDay, todayIso } from './calls';
import { grouped, money, poundsRounded, shortDate, toE164 } from './format';

/** Active clients missing an answer matching needs: the Pipeline's "Missing answers" filter. */
export const missingAnswers = (applicants: Applicant[]) => applicants.filter((a) => isActive(a) && gapsOf(a).length > 0);

// ── Every check, with the records it is about ───────────────────────

export type HealthGroup = 'Clients' | 'Homes' | 'Money' | 'Councils' | 'Keel itself';
export const HEALTH_GROUPS: readonly HealthGroup[] = ['Clients', 'Homes', 'Money', 'Councils', 'Keel itself'];
export type HealthLevel = 'costing' | 'slowing' | 'tidying';
export const HEALTH_LEVELS: ReadonlyArray<{ key: HealthLevel; label: string; words: string }> = [
  { key: 'costing', label: 'Costing you', words: 'Stops a match, a send or a payment' },
  { key: 'slowing', label: 'Slowing you down', words: 'Work waiting, or done twice' },
  { key: 'tidying', label: 'Tidying', words: 'For when it is quiet' },
];

export type HealthEntity = 'applicant' | 'property' | 'officer' | 'council' | 'inbox' | 'keel';
export interface HealthItem {
  entity: HealthEntity;
  /** the record the fix is on: a client's, home's or officer's id, else a council's name */
  id: string;
  /** who or what, for the list */
  name: string;
  /** what is wrong, in words. Never the words of a note, and never a number that should not be kept */
  detail: string;
  /** Keel's suggestion, to accept with one press */
  suggest?: { words: string; patch: Partial<Applicant> | Partial<Property> };
  /** the other records it is about: the second address, the second placement, which of their emails */
  also?: string[];
  /** what "That's right" is said about (`okKey`): a new answer has a new mark */
  mark: string;
}
export interface HealthCheck {
  key: string; group: HealthGroup; level: HealthLevel; label: string; why: string; items: HealthItem[];
  /** Keel could have this wrong, so it offers "That's right" */
  mayBeRight: boolean;
  /** the page with the same list, when there is one */
  href?: string;
}

export interface HealthInput {
  applicants: Applicant[]; deals: Deal[]; properties: Property[]; providers: Provider[]; officers: OfficerRecord[];
  placements: PlacementView[]; contactGaps: ContactGap[]; keptEmails?: ReadonlySet<string>; today?: string;
  duplicateGroups: DuplicateGroup[];
  /** the Bin and the website's enquiries: newest or not, only these */
  inbox: Array<{ id: string; status: string; created_at: string; source_hint: string | null }>;
  /** every placement record, to find two for one client */
  placementRows: Placement[];
  receivables: Receivable[];
  /** Keel's newest contact with a client */
  contactAt: (id: string) => string | null;
  /** when the automatic checks last ran (machine_ticks); undefined while it is not known */
  lastTick?: string | null;
  lha?: LhaTable;
  /** notes on clients' timelines, to look for numbers that should not be kept */
  notes?: Array<Pick<Activity, 'entity_type' | 'entity_id' | 'body'>>;
  /** what someone has said is right as it is (`okKey`) */
  ok?: ReadonlySet<string>;
  now?: Date;
}

/** The page that has the same list, from the same function. */
const HREF: Record<string, string> = {
  gaps: '/pipeline?missing=1', duplicates: '/pipeline?duplicates=1', emails: '/pipeline?emails=1', unassigned: '/pipeline?owner=none',
  splits: '/finances?view=placements&splits=1', signups: '/finances?view=placements&flagged=signup', no_contact: '/councils?show=contacts', not_allowed: '/councils?show=contacts',
  ...Object.fromEntries(PROPERTY_FIXES.map((f) => [`home_${f.key}`, `/properties?fix=${f.key}`])),
};

const DAY = 86_400_000;
const plural = (n: number, one: string, many = `${one}s`) => `${grouped(n)} ${n === 1 ? one : many}`;
/** A short mark of an answer, so "That's right" is about that answer and not the next one. Not reversible to it. */
function markOf(...parts: Array<string | number | null | undefined>): string {
  let h = 0x811c9dc5;
  for (const c of parts.map((p) => String(p ?? '')).join('|')) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return h.toString(36);
}

// ── The tests behind the new checks ─────────────────────────────────

/** A phone number in a shape that would not work: too short, too long, or a UK one with a digit missing. */
export function phoneProblem(raw: string | null | undefined): string | null {
  const typed = raw?.trim();
  const digits = typed?.replace(/[^\d+]/g, '') ?? '';
  if (!typed || toE164(typed) || /^0044[1-9]\d{9}$/.test(digits)) return null;
  // a UK number written in full that toE164 will not take has a digit too many or too few, whatever WhatsApp would say
  const uk = /^(?:\+44|0044|44|0(?!0))/.test(digits);
  if (!uk && waNumber(typed)) return null;
  const n = digits.replace(/\D/g, '').length;
  return n === 0 ? 'There is no number in it' : uk || n < 11 ? 'It has too many or too few digits' : 'It is not in a shape that would work';
}

/** The number that was probably meant: "+44 (0)7..." without the 0, or one missing the 0 at the front. */
export function meantPhone(raw: string | null | undefined): string | null {
  const d = (raw ?? '').replace(/[^\d+]/g, '');
  const rest = /^(?:\+44|0044|44)0([1-9]\d{9})$/.exec(d)?.[1] ?? /^(7\d{9})$/.exec(d)?.[1];
  return rest ? toE164(`0${rest}`) : null;
}

const yearsOld = (dob: string, today: string) => {
  const [y, m, d] = dob.slice(0, 10).split('-').map(Number), [ty, tm, td] = today.split('-').map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
};
/** A date of birth that cannot be right for someone looking for a home. */
export function birthProblem(dob: string | null | undefined, today = todayIso()): string | null {
  if (!dob) return null;
  if (dob.slice(0, 10) > today) return 'It is in the future';
  const age = yearsOld(dob, today);
  return !Number.isFinite(age) ? 'It is not a date' : age < 16 ? `It makes them ${age}` : age > 105 ? `It makes them ${age}` : null;
}

/** What is recorded about who is moving in does not add up, and what it looks like instead. */
export function householdProblem(a: Applicant): { words: string; patch: Partial<Applicant>; becomes: string } | null {
  const h = a.household_type, kids = a.children ?? 0, adults = a.adults ?? 0;
  if ((h === 'single' || h === 'couple') && kids > 0) return { words: `Recorded as ${h === 'single' ? 'single' : 'a couple'}, with ${plural(kids, 'child', 'children')}`, patch: { household_type: 'family' }, becomes: 'Family' };
  if (h === 'family' && kids === 0) return { words: 'Recorded as a family, with no children', patch: { household_type: adults >= 2 ? 'couple' : 'single' }, becomes: adults >= 2 ? 'Couple' : 'Single' };
  if (h === 'single' && adults >= 2) return { words: `Recorded as single, with ${adults} adults`, patch: { household_type: adults === 2 ? 'couple' : 'other' }, becomes: adults === 2 ? 'Couple' : 'Other' };
  return null;
}

/** Whether something is written in either council box, a borough or not. */
const councilBox = (a: Applicant) => (a.council || a.referring_borough || '').trim();

/** Every council name on the officer list that is written more than one way. */
export function namesTwoWays(officers: OfficerRecord[]): Array<{ council: string; ways: string[]; ids: string[] }> {
  const by = new Map<string, Map<string, string[]>>();
  for (const o of officers) {
    const written = o.council?.trim().replace(/\s+/g, ' ');
    const c = written ? councilNamed(written)?.name ?? canonicalBorough(written) : null;
    if (!written || !c) continue;
    const ways = by.get(c) ?? new Map<string, string[]>();
    ways.set(written, [...(ways.get(written) ?? []), String(o.id)]);
    by.set(c, ways);
  }
  return [...by].filter(([, w]) => w.size > 1).map(([council, w]) => ({ council, ways: [...w.keys()].sort((x, y) => w.get(y)!.length - w.get(x)!.length || x.localeCompare(y)), ids: [...w.values()].flat() }))
    .sort((x, y) => x.council.localeCompare(y.council));
}

/** Officers on the list twice: the same email, or the same name at the same council. One marked as left is off the list. */
export function officersTwice(all: OfficerRecord[]): OfficerRecord[][] {
  const officers = all.filter((o) => o.status !== 'left');
  const by = new Map<string, OfficerRecord[]>();
  const seen = new Map<string, OfficerRecord[]>();
  for (const o of officers) {
    const email = o.email?.trim().toLowerCase(), name = o.name?.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
    const where = councilOfOfficer(o)?.name ?? o.council?.trim().toLowerCase() ?? '';
    const keys = [email ? `e:${email}` : null, name?.includes(' ') && where ? `n:${name}|${where}` : null].filter((k): k is string => !!k);
    const group = keys.map((k) => seen.get(k)).find(Boolean) ?? [];
    group.push(o);
    for (const k of keys) seen.set(k, group);
    by.set(String(officers.indexOf(group[0])), group);
  }
  return [...new Set(by.values())].filter((g) => g.length > 1);
}

/** Someone marked as left whose other record is still in use: a second record tidied away, not a leaver. */
function stillHere(left: OfficerRecord, officers: OfficerRecord[]): boolean {
  return officersTwice([{ ...left, status: 'active' }, ...officers.filter((o) => o.id !== left.id)]).some((g) => g.some((o) => o.id === left.id));
}

// ── Keel itself ─────────────────────────────────────────────────────

/** The website usually sends several enquiries a day (the longest gap up to December 2026 was under 3 days), and the
 *  automatic checks run every 15 minutes. */
const WEBSITE_QUIET_DAYS = 3, CHECKS_QUIET_HOURS = 2;
export interface KeelFact { key: 'lha' | 'website' | 'checks'; label: string; words: string; wrong: string | null }

const agoWords = (iso: string, now: Date) => {
  const mins = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 60_000));
  return mins < 60 ? `${plural(mins, 'minute')} ago` : mins < 48 * 60 ? `${plural(Math.round(mins / 60), 'hour')} ago` : `${plural(Math.floor(mins / 1440), 'day')} ago`;
};

/** What Keel runs on, and whether any of it has gone quiet or out of date. */
export function keelFacts(x: Pick<HealthInput, 'inbox' | 'lastTick' | 'lha' | 'now'>): KeelFact[] {
  const now = x.now ?? new Date(), today = isoDay(now);
  const t = x.lha ?? lhaTable();
  const ends = Number(/to (\d{4})/.exec(t.year)?.[1] ?? 0);
  const over = ends > 0 && today >= `${ends}-04-01`;
  const site = x.inbox.filter((i) => /^website/i.test(i.source_hint ?? '')).map((i) => i.created_at).sort().pop() ?? null;
  const siteQuiet = !site || now.getTime() - Date.parse(site) > WEBSITE_QUIET_DAYS * DAY;
  const tickQuiet = !x.lastTick || now.getTime() - Date.parse(x.lastTick) > CHECKS_QUIET_HOURS * 3_600_000;
  return [
    { key: 'lha', label: 'LHA rates', words: `${t.year}, ${lhaSourceWords(t)}${over || !ends ? '' : `. New rates are due on ${shortDate(`${ends}-04-01`)}`}`,
      wrong: over ? `The ${ends} to ${ends + 1} rates are out: load them in Team settings` : !lhaVerified(t) ? 'Not loaded from gov.uk with their source' : lhaLooksRounded(t.rates) ? 'They look rounded to whole pounds: load the gov.uk file again' : null },
    { key: 'website', label: 'Last website enquiry', words: site ? agoWords(site, now) : 'None yet', wrong: siteQuiet ? `Nothing from the website form for ${site ? plural(Math.floor((now.getTime() - Date.parse(site)) / DAY), 'day') : 'a while'}: check the form still works` : null },
    ...(x.lastTick === undefined ? [] : [{ key: 'checks' as const, label: 'Last automatic checks', words: x.lastTick ? agoWords(x.lastTick, now) : 'Never', wrong: tickQuiet ? 'They should run every 15 minutes' : null }]),
  ];
}

// ── The checks ──────────────────────────────────────────────────────

const STATUS_WORDS: Record<Property['status'], string> = { void: 'available', under_offer: 'under offer', let: 'let', withdrawn: 'withdrawn' };
const HOME_LEVEL: Record<PropertyFix, HealthLevel> = { status: 'costing', long: 'costing', stale: 'slowing', provider: 'slowing', type: 'costing', rent: 'costing', area: 'costing', doubt: 'costing' };

/** Every check with what it found, the ones with nothing wrong too. */
export function healthChecks(x: HealthInput): HealthCheck[] {
  const now = x.now ?? new Date(), today = isoDay(now);
  const people = x.applicants.filter((a) => stillToHouse(a));
  const active = people.filter((a) => isActive(a, now));
  const byId = new Map(x.applicants.map((a) => [a.id, a]));
  const nameOf = (id: string) => byId.get(id)?.full_name ?? 'A client no longer in Keel';
  const c = (a: Applicant, detail: string, mark = '', suggest?: HealthItem['suggest']): HealthItem => ({ entity: 'applicant', id: a.id, name: a.full_name, detail, mark: mark || markOf(detail), ...(suggest ? { suggest } : {}) });
  const h = (p: Property, detail: string, mark = '', also?: string[]): HealthItem => ({ entity: 'property', id: p.id, name: shortAddress(p.address_line), detail, mark: mark || markOf(detail), ...(also ? { also } : {}) });
  const o = (r: OfficerRecord, detail: string, also?: string[]): HealthItem => ({ entity: 'officer', id: String(r.id), name: r.name?.trim() || r.council?.trim() || 'An officer', detail, mark: markOf(detail, ...(also ?? [])), ...(also ? { also } : {}) });
  const out: HealthCheck[] = [];
  const add = (group: HealthGroup, key: string, level: HealthLevel, label: string, why: string, items: HealthItem[], mayBeRight = false) => {
    out.push({ key, group, level, label, why, mayBeRight, ...(HREF[key] ? { href: HREF[key] } : {}), items: mayBeRight && x.ok?.size ? items.filter((i) => !x.ok!.has(okKey(key, i))) : items });
  };

  // Clients
  const bin = x.inbox.filter((i) => i.status === 'review').sort((p, q) => p.created_at.localeCompare(q.created_at));
  const old = (i: { created_at: string }) => now.getTime() - Date.parse(i.created_at) > 7 * DAY;
  const binItem = (i: { id: string; created_at: string }): HealthItem => ({ entity: 'inbox', id: i.id, name: `Arrived ${shortDate(i.created_at)}`, detail: agoWords(i.created_at, now), mark: '' });
  add('Clients', 'bin_week', 'costing', 'In the Bin for over a week', 'Nobody has looked at them, so nobody can be matched', bin.filter(old).map(binItem));
  add('Clients', 'bin', 'slowing', 'Waiting in the Bin', 'New messages from the last week, not confirmed or discarded yet', bin.filter((i) => !old(i)).map(binItem));
  add('Clients', 'gaps', 'costing', 'Missing answers matching needs', 'Their matches are a best guess until we know', missingAnswers(x.applicants).map((a) => c(a, `Missing: ${gapWords(gapsOf(a))}`)));
  add('Clients', 'phone', 'costing', 'Phone number that would not work', 'A message or a call cannot reach them', people.flatMap((a) => {
    const w = phoneProblem(a.phone), meant = w ? meantPhone(a.phone) : null;
    return w ? [c(a, w, markOf(a.phone), meant ? { words: `Change to ${meant}`, patch: { phone: meant } } : undefined)] : [];
  }), true);
  add('Clients', 'emails', 'costing', 'Emails to fix', 'Addresses that would not arrive', emailsToFix(x.applicants, x.officers, x.keptEmails).map((b): HealthItem => ({
    entity: b.applicant ? 'applicant' : 'officer', id: b.applicant?.id ?? String(b.officer?.id), name: b.who, detail: `${b.what}: ${b.wrong}`, also: [b.key], mark: markOf(b.value) })));
  add('Clients', 'birth', 'costing', 'Date of birth that cannot be right', 'Their age decides the rate they are paid', people.flatMap((a) => { const w = birthProblem(a.date_of_birth, today); return w ? [c(a, w, markOf(a.date_of_birth))] : []; }), true);
  add('Clients', 'age_band', 'costing', 'Date of birth and age group disagree', 'One of them gives the wrong LHA rate', people.flatMap((a) => {
    if (!a.date_of_birth || !a.age_band || birthProblem(a.date_of_birth, today)) return [];
    const should = yearsOld(a.date_of_birth, today) < 35 ? 'under_35' as const : '35_plus' as const;
    const words = { under_35: 'under 35', '35_plus': '35 or over' };
    return should === a.age_band ? [] : [c(a, `Marked ${words[a.age_band]}, but their date of birth makes them ${words[should]}`, markOf(a.date_of_birth, a.age_band), { words: `Change to ${words[should]}`, patch: { age_band: should } })];
  }), true);
  add('Clients', 'household', 'costing', 'Household that does not add up', 'It decides the size of home and the rate', people.flatMap((a) => {
    const w = householdProblem(a);
    return w ? [c(a, w.words, markOf(a.household_type, a.adults, a.children), { words: `Change to ${w.becomes}`, patch: w.patch })] : [];
  }), true);
  const quiet = new Map(active.map((a) => [a.id, quietOf(a, x.contactAt(a.id), now)]));
  add('Clients', 'no_reply', 'slowing', 'Nothing from us logged', 'It looks like nobody replied. If you have spoken, say when and how', active
    .filter((a) => !quiet.get(a.id)!.heard && now.getTime() - Date.parse(receivedAt(a)) > DAY).map((a) => c(a, quiet.get(a.id)!.words, 'none')).sort((p, q) => quiet.get(q.id)!.days - quiet.get(p.id)!.days));
  add('Clients', 'step_undated', 'slowing', 'Next step with no date', 'It will never come up as due', active.filter((a) => !a.next_call_at && a.next_step?.trim()).map((a) => c(a, 'A next step is written, with no day to do it')));
  add('Clients', 'no_step', 'slowing', 'No next step', 'Nothing brings them back to you', active.filter((a) => !a.next_call_at && !a.next_step?.trim()).map((a) => c(a, 'Nothing booked')));
  add('Clients', 'council', 'slowing', 'No council', 'Keel cannot tell who pays an incentive, or where to look first', people.filter((a) => !councilBox(a)).map((a) => {
    const found = councilOfEmail(a.officer_email)?.name;
    return c(a, found ? `Their officer works for ${found}` : 'Not recorded', '', found ? { words: `Set to ${found}`, patch: { council: found } } : undefined);
  }));
  add('Clients', 'council_officer', 'tidying', 'Past clients: an officer, but no council', 'Their officer\'s email says which one', x.applicants.filter((a) => !stillToHouse(a) && !councilBox(a) && a.officer_email?.includes('@')).map((a) => {
    const found = councilOfEmail(a.officer_email)?.name;
    return c(a, found ? `Their officer works for ${found}` : 'Not a council\'s email address', '', found ? { words: `Set to ${found}`, patch: { council: found } } : undefined);
  }), true);
  add('Clients', 'ice', 'slowing', 'On ice with no way back', 'No return date, or it has passed', people.filter((a) => a.iced_at && (!a.iced_until || !isIced(a, now))).map((a) => c(a, a.iced_until ? `They were due back ${shortDate(a.iced_until)}` : 'No return date', markOf(a.iced_until))));
  add('Clients', 'duplicates', 'slowing', 'Possible duplicates', 'The same person twice: merge them, or say they are not the same', x.duplicateGroups.map((g) => ({ entity: 'applicant' as const, id: g.keep.id, name: g.keep.full_name, detail: g.reasons.join(', ').replace(/^./, (w) => w.toUpperCase()), also: g.clients.filter((k) => k.id !== g.keep.id).map((k) => k.id), mark: markOf(...g.clients.map((k) => k.id).sort()) })));
  add('Clients', 'unassigned', 'slowing', 'Not assigned to anyone', 'Nobody has them as theirs', active.filter((a) => !a.assigned_to).map((a) => c(a, 'Nobody has them')));

  // Homes
  const pounds = (n: number) => `${poundsRounded(n)} pcm`;
  const clash = new Map(statusClashes(x.properties, x.deals).map((k) => [k.property.id, k]));
  for (const f of PROPERTY_FIXES) add('Homes', `home_${f.key}`, HOME_LEVEL[f.key], f.label, f.why, homesToFix(f.key, x.properties, { providers: x.providers, deals: x.deals, today }).map((p) => ({ ...h(p,
    f.key === 'status' ? clash.get(p.id)?.why ?? f.why : f.key === 'stale' || f.key === 'long' ? `Not confirmed for ${plural(daysSinceConfirmed(p, today), 'day')}` : f.key === 'rent' && p.rent_text ? `It says "${p.rent_text}"` : f.key === 'doubt' ? areaDoubt(p)!.why : f.label),
    ...(f.key === 'status' && clash.has(p.id) ? { suggest: { words: `Mark as ${STATUS_WORDS[clash.get(p.id)!.to]}`, patch: { status: clash.get(p.id)!.to } } } : {}) })));
  add('Homes', 'home_area_two', 'slowing', 'Near each other, in different LHA areas', 'Both can be right, as an area can end in the middle of a postcode', areasDisagree(x.properties).map(({ property: p, options }) =>
    h(p, `Set to ${lhaAreaFor(p)!.brma}. Another home in ${sectorOf(p.postcode ?? '') ?? sectorOf(p.address_line)} is set to ${options.filter((o) => o !== lhaAreaFor(p)?.brma).join(' and ')}`)), true);
  add('Homes', 'home_twice', 'slowing', 'The same address twice', 'Clients could be sent the same home as two', sameAddress(x.properties).map((g) => h(g[0], `On the list ${g.length === 2 ? 'twice' : `${g.length} times`}${hasNumber(g[0]) ? '' : ', with no door number: if they are two homes, add their numbers'}`, markOf(...g.map((p) => p.id).sort()), g.slice(1).map((p) => p.id))), true);
  add('Homes', 'home_odd_rent', 'costing', 'Rent far from others like it', 'Usually a typing mistake, and it hides the home from the right clients', oddRents(x.properties).map((r) => h(r.property, `${pounds(r.rent)}, others like it are about ${pounds(r.usual)}`, markOf(r.rent))), true);
  add('Homes', 'home_kitchen', 'slowing', 'Kind of kitchen not recorded', 'Own or shared decides who it suits', noKitchen(x.properties).map((p) => h(p, 'Own kitchen, shared kitchen or a room')));
  add('Homes', 'home_floor', 'slowing', 'Floor not recorded', 'Someone who cannot do stairs has to ask first', noFloor(x.properties).map((p) => h(p, 'Which floor, and is there a lift')));
  add('Homes', 'home_photos', 'tidying', 'No photos or video', 'It can still be sent without them', noMedia(x.properties).map((p) => h(p, 'None recorded')));

  // Money: every item is on the client it is about
  const splits = splitsToRecord(x.placements);
  const v = (p: PlacementView, detail: string, mark = ''): HealthItem => ({ entity: 'applicant', id: p.deal.applicant_id, name: nameOf(p.deal.applicant_id), detail, also: p.placement ? [p.placement.id] : [], mark: mark || markOf(detail, p.deal.id) });
  const twins = new Map<string, Placement[]>();
  for (const p of x.placementRows) twins.set(p.applicant_id, [...(twins.get(p.applicant_id) ?? []), p]);
  add('Money', 'placed_twice', 'costing', 'Two placement records for one client', 'Fees and incentives could be counted twice', [...twins].filter(([, l]) => l.length > 1).map(([id, l]) => ({ entity: 'applicant' as const, id, name: nameOf(id), detail: `${l.length} records`, also: l.map((p) => p.id), mark: markOf(...l.map((p) => p.id).sort()) })), true);
  // a record on no move-in is on no page: Finances reads the clients who have moved in
  const shown = new Set(x.placements.map((p) => p.placement?.id));
  add('Money', 'placed_loose', 'slowing', 'Placement record with no move-in', 'It is not on Finances, so nobody will see it', x.placementRows.filter((p) => !shown.has(p.id) && twins.get(p.applicant_id)!.length === 1)
    .map((p) => ({ entity: 'applicant' as const, id: p.applicant_id, name: nameOf(p.applicant_id), detail: p.move_in_date ? `Says they moved in ${shortDate(p.move_in_date)}` : 'No move-in recorded', also: [p.id], mark: markOf(p.id) })), true);
  const recorded = new Set([...x.placementRows.map((p) => p.applicant_id), ...x.placements.filter((p) => p.placement).map((p) => p.deal.applicant_id)]);
  add('Money', 'placed_none', 'costing', 'Placed, with no placement record', 'Nothing says what Keel is owed', x.applicants.filter((a) => isHoused(a) && !recorded.has(a.id)).map((a) => c(a, 'No record of who pays Keel, or how')));
  add('Money', 'no_amount', 'costing', 'Placement with no fee or incentive', 'It cannot be invoiced or chased', x.placements.filter((p) => p.fee?.amount == null && p.incentive?.amount == null).map((p) => v(p, p.fee || p.incentive ? 'An amount is missing' : 'Nothing on Finances')), true);
  add('Money', 'no_split_written', 'costing', 'No split agreed in writing', 'An incentive could be argued over', x.placements.filter((p) => p.flags.some((f) => f.key === 'no_written_split')).map((p) => v(p, p.incentive?.amount != null ? `${money(p.incentive.amount)} incentive` : 'Incentive amount not known')));
  add('Money', 'splits', 'costing', 'Splits to record', `Who gets what of ${money(splits.amount)} in incentives`, splits.views.map((p) => v(p, p.incentive?.amount != null ? `${money(p.incentive.amount)} incentive` : 'Incentive amount not known')));
  add('Money', 'signups', 'slowing', 'Sign-ups to finish', 'The partner, how Keel is paid or who invoices is missing', x.placements.filter((p) => placementToDo(p).length > 0).map((p) => v(p, `Missing: ${placementToDo(p).join(', ')}`)));
  const r = (m: Receivable, detail: string): HealthItem => ({ entity: 'applicant', id: m.applicant_id, name: nameOf(m.applicant_id), detail, also: [m.id], mark: markOf(m.id) });
  const what = (m: Receivable) => `${m.kind === 'incentive' ? 'Incentive' : 'Letting fee'}${m.amount == null ? '' : ` of ${money(m.amount)}`}`;
  add('Money', 'owed_undated', 'costing', 'Owed, with no due date', 'It can never show as late', x.receivables.filter((m) => isOpen(m) && !m.due_on && !awaitingSignUp(m, today)).map((m) => r(m, what(m))));
  add('Money', 'paid_undated', 'tidying', 'Paid, with no date', 'It is missing from the month it came in', x.receivables.filter((m) => m.status === 'paid' && !m.paid_on).map((m) => r(m, what(m))));

  // Councils
  const list = listHealth(x.officers, [], { today });
  const none = x.contactGaps.filter((g) => g.why === 'none');
  const council = (name: string, detail: string, mark = '', also?: string[]): HealthItem => ({ entity: 'council', id: name, name, detail, mark: mark || markOf(detail), ...(also ? { also } : {}) });
  const homes = (g: ContactGap) => `${plural(g.council.homes.length, 'home')} there`;
  add('Councils', 'not_allowed', 'costing', 'Homes there, nobody you may email', 'Officers are listed, but none has opted in or sent a client', x.contactGaps.filter((g) => g.why === 'not_allowed').map((g) => council(g.council.council.name, homes(g))));
  add('Councils', 'officer_bounced', 'costing', 'Officers whose email bounced', 'Nothing Keel sends them arrives', list.bounced.map((f) => o(f, 'Their email came back')), true);
  add('Councils', 'no_contact', 'slowing', 'Homes there, no contact yet', 'Nobody from the council is on the officer list', none.map((g) => council(g.council.council.name, homes(g))));
  add('Councils', 'officer_left', 'tidying', 'Officers who have left', 'Someone else may have their clients now', list.left.filter((f) => !stillHere(f, x.officers)).map((f) => o(f, f.status_date ? `Left ${shortDate(f.status_date)}` : 'Marked as left')), true);
  add('Councils', 'officer_twice', 'tidying', 'Officers listed twice', 'They could be sent the same list twice', officersTwice(x.officers).map((g) => o(g[0], `On the list ${g.length === 2 ? 'twice' : `${g.length} times`}`, g.slice(1).map((k) => String(k.id)))), true);
  add('Councils', 'council_names', 'tidying', 'A council written two ways', 'Its officers and figures can be split between them', namesTwoWays(x.officers).map((n) => council(n.council, n.ways.map((w) => `"${w}"`).join(', '), markOf(...n.ways), n.ids)), true);

  // Keel itself
  const facts = keelFacts({ ...x, now });
  const fact = (key: KeelFact['key'], level: HealthLevel, label: string, why: string) => add('Keel itself', `keel_${key}`, level, label, why, facts.filter((f) => f.key === key && f.wrong).map((f) => ({ entity: 'keel' as const, id: key, name: f.label, detail: f.wrong!, mark: '' })));
  fact('lha', 'costing', 'LHA rates to load', 'Every match is worked out from them');
  fact('website', 'costing', 'The website has gone quiet', 'Enquiries may not be reaching the Bin');
  fact('checks', 'slowing', 'The automatic checks have stopped', 'They keep every client\'s priority up to date');
  add('Keel itself', 'sensitive', 'slowing', 'Numbers that should not be kept', 'Take them out of the notes: Keel does not need them', sensitiveNotes(x), true);
  return out;
}

/** Whose notes look to hold a number that should not be kept, and what kind. Never the number. */
export function sensitiveNotes(x: Pick<HealthInput, 'applicants' | 'properties' | 'notes'>): HealthItem[] {
  const lines = new Map<string, string[]>();
  for (const n of x.notes ?? []) if (n.entity_type === 'applicant') { const l = lines.get(n.entity_id); if (l) l.push(n.body); else lines.set(n.entity_id, [n.body]); }
  const find = (texts: Array<string | null | undefined>) => {
    const found = texts.flatMap((t) => sensitiveIn(t));
    const kinds = [...new Set(found.map((f) => f.kind))];
    return kinds.length ? { detail: `What looks like ${sensitiveWords(kinds)}`, mark: kinds.sort().map((k) => `${k.replace('_', '')}${found.filter((f) => f.kind === k).reduce((s, f) => s + f.n, 0)}`).join('') } : null;
  };
  return [
    ...x.applicants.flatMap((a): HealthItem[] => { const f = find([a.notes, a.requirements, ...(lines.get(a.id) ?? [])]); return f ? [{ entity: 'applicant', id: a.id, name: a.full_name, ...f }] : []; }),
    ...x.properties.flatMap((p): HealthItem[] => { const f = find([p.notes]); return f ? [{ entity: 'property', id: p.id, name: shortAddress(p.address_line), ...f }] : []; }),
  ];
}

// ── The score ───────────────────────────────────────────────────────

export const HOW_SCORED = 'Every record starts at 100 and loses 50 for each thing costing you, 20 for each slowing you down and 5 for tidying. Clients still being housed and available homes count the most, old lost clients hardly at all.';
const LOSS: Record<HealthLevel, number> = { costing: 50, slowing: 20, tidying: 5 };
const GROUP_WEIGHT: Record<HealthGroup, number> = { Clients: 40, Homes: 30, Money: 15, Councils: 10, 'Keel itself': 5 };

export interface HealthScore {
  score: number; toFix: number; groups: Array<{ group: HealthGroup; score: number; toFix: number }>;
  /** what each check takes off the score, by its key: what matters most comes first */
  cost: ReadonlyMap<string, number>;
}

/** One score out of 100, how many things there are to fix, and the five bars. */
export function healthScore(checks: HealthCheck[], x: Pick<HealthInput, 'applicants' | 'properties' | 'officers' | 'placements' | 'contactGaps' | 'now'>): HealthScore {
  const now = x.now ?? new Date();
  const client = (a: Applicant) => (isActive(a, now) ? 1 : stillToHouse(a) ? 0.5 : isHoused(a) ? 0.25 : 0.05);
  // every record a group is about, and how much each counts
  const all: Record<HealthGroup, Map<string, number>> = {
    Clients: new Map(x.applicants.map((a) => [`applicant:${a.id}`, client(a)])),
    Homes: new Map(x.properties.filter((p) => p.status === 'void').map((p) => [`property:${p.id}`, 1])),
    Money: new Map([...x.applicants.filter(isHoused).map((a) => a.id), ...x.placements.map((p) => p.deal.applicant_id)].map((id) => [`applicant:${id}`, 1])),
    Councils: new Map([...x.officers.map((o) => `officer:${o.id}`), ...x.contactGaps.map((g) => `council:${g.council.council.name}`)].map((k) => [k, 1])),
    'Keel itself': new Map(['keel:lha', 'keel:website', 'keel:checks', 'keel:sensitive'].map((k) => [k, 1])),
  };
  const lost = new Map<HealthGroup, Map<string, number>>(HEALTH_GROUPS.map((g) => [g, new Map()]));
  const toFix = new Map<HealthGroup, number>(), cost = new Map<string, number>();
  for (const k of checks) {
    toFix.set(k.group, (toFix.get(k.group) ?? 0) + k.items.length);
    // notes holding numbers are one thing to put right in Keel, however many there are
    for (const key of k.key === 'sensitive' ? (k.items.length ? ['keel:sensitive'] : []) : k.items.map((i) => `${i.entity}:${i.id}`)) {
      if (!all[k.group].has(key)) all[k.group].set(key, 1);
      const l = lost.get(k.group)!;
      l.set(key, (l.get(key) ?? 0) + LOSS[k.level]);
      cost.set(k.key, (cost.get(k.key) ?? 0) + LOSS[k.level] * all[k.group].get(key)!);
    }
  }
  const groups = HEALTH_GROUPS.map((group) => {
    let kept = 0, weight = 0;
    for (const [key, w] of all[group]) { weight += w; kept += w * Math.max(0, 100 - (lost.get(group)!.get(key) ?? 0)); }
    const fix = toFix.get(group) ?? 0, raw = weight ? kept / weight : 100;
    // 100 is kept for nothing wrong at all
    return { group, score: fix && raw > 99 ? 99 : Math.round(raw), toFix: fix };
  });
  const total = groups.reduce((s, g) => s + GROUP_WEIGHT[g.group], 0);
  // in points off the score
  for (const k of checks) { let w = 0; for (const v of all[k.group].values()) w += v; if (cost.has(k.key)) cost.set(k.key, (cost.get(k.key)! / w) * (GROUP_WEIGHT[k.group] / total)); }
  const fix = groups.reduce((s, g) => s + g.toFix, 0);
  const raw = groups.reduce((s, g) => s + g.score * GROUP_WEIGHT[g.group], 0) / total;
  return { score: fix && raw > 99 ? 99 : Math.round(raw), toFix: fix, groups, cost };
}

// What a check found, as one would say it: for one, and for more. Keel's own have only one way.
const IN_WORDS: Record<string, [one: string, more: string]> = {
  bin_week: ['message has waited over a week in the Bin', 'messages have waited over a week in the Bin'],
  bin: ['message is waiting in the Bin', 'messages are waiting in the Bin'],
  gaps: ['client is missing an answer', 'clients are missing an answer'],
  phone: ['phone number would not work', 'phone numbers would not work'],
  emails: ['email to fix', 'emails to fix'],
  birth: ['date of birth cannot be right', 'dates of birth cannot be right'],
  age_band: ['client is in the wrong age group for their date of birth', 'clients are in the wrong age group for their date of birth'],
  household: ['household does not add up', 'households do not add up'],
  no_reply: ['client has nothing from us logged', 'clients have nothing from us logged'],
  step_undated: ['next step has no date', 'next steps have no date'],
  no_step: ['client has no next step', 'clients have no next step'],
  council: ['client has no council', 'clients have no council'],
  council_officer: ['past client has no council', 'past clients have no council'],
  ice: ['client is on ice with no way back', 'clients are on ice with no way back'],
  duplicates: ['possible duplicate', 'possible duplicates'],
  unassigned: ['client is not assigned to anyone', 'clients are not assigned to anyone'],
  home_status: ['home has a status that does not fit', 'homes have a status that does not fit'],
  home_long: ['home has not been confirmed for a long time', 'homes have not been confirmed for a long time'],
  home_stale: ['home is due a check with the supplier', 'homes are due a check with the supplier'],
  home_provider: ['home has no provider', 'homes have no provider'],
  home_type: ['home has no type', 'homes have no type'],
  home_rent: ['home has no rent', 'homes have no rent'],
  home_area: ['home has no LHA area', 'homes have no LHA area'],
  home_doubt: ['home has an LHA area nobody is sure of', 'homes have an LHA area nobody is sure of'],
  home_area_two: ['home is set to a different LHA area from one nearby', 'homes are set to different LHA areas from ones nearby'],
  home_twice: ['address is on the list twice', 'addresses are on the list twice'],
  home_odd_rent: ['rent is far from others like it', 'rents are far from others like them'],
  home_kitchen: ['home has no kitchen recorded', 'homes have no kitchen recorded'],
  home_floor: ['home has no floor recorded', 'homes have no floor recorded'],
  home_photos: ['home has no photos or video', 'homes have no photos or video'],
  placed_twice: ['client has two placement records', 'clients have two placement records'],
  placed_loose: ['placement record has no move-in', 'placement records have no move-in'],
  placed_none: ['placed client has no placement record', 'placed clients have no placement record'],
  no_amount: ['placement has no fee or incentive', 'placements have no fee or incentive'],
  no_split_written: ['incentive has no split in writing', 'incentives have no split in writing'],
  splits: ['incentive split to record', 'incentive splits to record'],
  signups: ['sign-up to finish', 'sign-ups to finish'],
  owed_undated: ['payment owed has no due date', 'payments owed have no due date'],
  paid_undated: ['payment has no date paid', 'payments have no date paid'],
  not_allowed: ['council has homes but nobody you may email', 'councils have homes but nobody you may email'],
  officer_bounced: ['officer\'s email bounced', 'officers\' emails bounced'],
  no_contact: ['council has homes but no contact', 'councils have homes but no contact'],
  officer_left: ['officer has left', 'officers have left'],
  officer_twice: ['officer is listed twice', 'officers are listed twice'],
  council_names: ['council is written two ways', 'councils are written two ways'],
  sensitive: ['client or home has a number in its notes that should not be kept', 'clients or homes have numbers in their notes that should not be kept'],
};
const KEEL_WORDS: Record<string, string> = { keel_lha: 'The LHA rates need loading', keel_website: 'The website has gone quiet', keel_checks: 'The automatic checks have stopped' };

/** "46 clients are missing an answer": what a check found, in a sentence. */
export function foundWords(k: Pick<HealthCheck, 'key' | 'label' | 'items'>): string {
  const n = k.items.length, w = IN_WORDS[k.key];
  return KEEL_WORDS[k.key] ?? (w ? `${grouped(n)} ${w[n === 1 ? 0 : 1]}` : `${k.label}: ${grouped(n)}`);
}

/** What is missing most, for the bar chart: each check with something in it, biggest first. */
export const missingMost = (checks: HealthCheck[], most = 8) => checks.filter((k) => k.items.length > 0).sort((p, q) => q.items.length - p.items.length || p.label.localeCompare(q.label)).slice(0, most);
