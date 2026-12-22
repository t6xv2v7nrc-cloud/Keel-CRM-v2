// The Keel mailer layout: the one format every "available properties" email uses (the owner's keel-mailer rules, after
// his 14 December 2026 original). A short intro, PROPERTIES AVAILABLE, one table per area, one closing line, the
// signature. Never numbered lists, never "LHA: the 1 bed rate in ..." sentences, never "TBC".
//
//   Areas     London boroughs A to Z, then outside London by county with the town in brackets ("Essex (Thurrock)";
//             Hertfordshire, Surrey, Berkshire, West Sussex and Kent on their own). Rows by rent, lowest first.
//   Columns   every home at or under the LHA: Address, Type, Bills, Benefits, Monthly Rent (the council version).
//             Any home over it: LHA rate, with how far over or under, instead of Benefits (the mixed version).
//   Rows      flats in one building with the same type, rent and bills share a row ("Flats 1, 3 and 5, 27 Ferndown").
//   Claims    "no deposit or RIA" and "at or below the LHA" are only written when they are true of every home in it.
//
// The same list is written as HTML (for Outlook), as plain text (for email apps) and for WhatsApp, from one reading.

import type { Sendable } from './mailer';
import type { Checks } from './propertyChecks';
import type { Property } from './types';
import { BILLS_LABEL } from './propertyChecks';
import { lhaSizeOf, overLha, rateFor } from './lha';
import type { LhaSize } from './lha';
import { councilOfProperty, countyOf, districtOfProperty } from './councilPlaces';
import { POSTCODE_PLACES } from '../data/postcode-places';
import { moneyExact, poundsRounded, shortDate } from './format';
import { credentialLines } from './business';
import { activeSettings } from './settings';
import type { AppSettings } from './settings';
import { todayIso } from './calls';

// ── The LHA a home is judged against ───────────────────────────────

export interface MailRate { rate: number; /** rent minus the rate */ gap: number | null; size: LhaSize; /** ", shared rate", ", 4-bed cap", ", 3-bed rate" */ note: string; /** the landlord wants a bigger household than the bedrooms */ family: LhaSize | null }

/** The LHA to print beside a rent: its own size's rate where it is; a room's shared rate; 5 beds and more at the 4 bed
 *  rate; and where a landlord wants a bigger household ("Outer South West London (3-bed rate)"), that rate. */
export function mailRate(p: Property, checks: Pick<Checks, 'lha' | 'gap'>): MailRate | null {
  const l = checks.lha;
  if (!l) return null;
  const asked = /\((\d)\s*-?\s*bed rate\)/i.exec(p.lha_area ?? '');
  const own = lhaSizeOf(p);
  if (asked && own !== 'shared' && Number(asked[1]) > Number(own ?? 0)) {
    const size = Math.min(4, Number(asked[1])) as LhaSize;
    const rate = rateFor(l.area.brma, size);
    if (rate !== null) return { rate, gap: l.rent === null ? null : Math.round((l.rent - rate) * 100) / 100, size, note: `, ${size}-bed rate`, family: size };
  }
  const beds = p.bedrooms ?? Number(/(\d+)\s*-?\s*bed/i.exec(p.property_type ?? '')?.[1] ?? 0);
  return { rate: l.rate, gap: l.diff, size: l.size, note: l.size === 'shared' ? ', shared rate' : beds > 4 ? ', 4-bed cap' : '', family: null };
}

/** "at LHA", "£30 under", "£400 over", with the rate's name when it is not the plain one: "£142 over, shared rate". */
export function againstWords(r: MailRate): string {
  if (r.gap === null) return '';
  const words = Math.abs(r.gap) < 1 ? 'at LHA' : `${poundsRounded(Math.abs(r.gap))} ${r.gap > 0 ? 'over' : 'under'}`;
  return `${words}${r.note}`;
}

// ── Words in a row ─────────────────────────────────────────────────

const FOLLOW: Record<string, string> = { door: 'door number', house: 'house number', flat: 'flat number', room: 'room number', unit: 'unit number' };
// not hill, green, park or house: Forest Hill and Palmers Green are places
const STREET = /\b(road|street|rise|avenue|lane|close|drive|way|crescent|gardens|terrace|place|grove|court|square|mews|walk|row|parade|yard|wharf|path|mead)$/i;
const LONDON_POSTAL = /^(?:N|E|W|SE|SW|NW|EC|WC)\d/;
const PC = /\b([A-Z]{1,2}\d[A-Z\d]?)(?:\s*(\d[A-Z]{2}))?\b(?=[\s,(]*(?:\(|$|,))/;

/** The town to add to an address that stops at the street: London in a London postcode, else its area, else the one
 *  place its postcode district covers. */
function townFor(p: Property, district: string | null): string | null {
  if (district && LONDON_POSTAL.test(district)) return 'London';
  if (p.area?.trim() && !/^london$/i.test(p.area)) return p.area.trim();
  const places = POSTCODE_PLACES[district ?? ''];
  return places && !places.includes(',') ? places.replace(/\s*\(.*\)$/, '') : null;
}

/** An address as the mailer prints it: never "TBC", the floor left to Type, a town and a postcode when they were missing. */
export function mailAddress(p: Property): string {
  let a = p.address_line.replace(/\s+/g, ' ').trim();
  const district = districtOfProperty(p);
  const whole = p.postcode?.trim().toUpperCase() ?? '';
  if (/^(?:address\s+)?(?:TBC|to be confirmed)\b/i.test(a)) {
    const council = councilOfProperty(p);
    const place = council && council.county === null ? council.name : p.area?.trim() || (POSTCODE_PLACES[district ?? ''] ?? '').split(',')[0].trim() || council?.name || '';
    return `${[place, whole || district].filter(Boolean).join(' ')} (full address to follow)`;
  }
  let follow = '';
  a = a.replace(/\s*\(\s*(door|house|flat|room|unit)\s+(?:no\.?|number)\s*(?:TBC|to be confirmed|to follow)\s*\)/i, (_, what: string) => { follow = ` (${FOLLOW[what.toLowerCase()]} to follow)`; return ''; });
  a = a.replace(/^(flat|room|unit)\s+(?:no\.?\s*)?(?:TBC|to be confirmed)\s*,\s*/i, (_, what: string) => { follow = ` (${FOLLOW[what.toLowerCase()]} to follow)`; return ''; });
  a = a.replace(/,?\s*(?:ground|basement|lower ground|top|\d+(?:st|nd|rd|th))\s+floor(?:\s+(?:studio|flat|room|\d-?\s*bed\w*))?(?=,|$|\s*\()/i, '');
  a = a.replace(/\s*\bTBC\b\.?/gi, '').replace(/\(\s*\)/g, '').replace(/\s+,/g, ',').replace(/,\s*,/g, ',').replace(/[,\s]+$/, '');
  // pull the postcode off the end, to see whether a town is there
  const m = PC.exec(a.toUpperCase());
  let body = a, pc = whole;
  if (m && m.index > 0) { body = a.slice(0, m.index).replace(/[,\s]+$/, ''); pc = [m[1], m[2]].filter(Boolean).join(' ') || whole; if (whole.length > pc.length && whole.startsWith(pc.split(' ')[0])) pc = whole; }
  const parts = body.split(',').map((x) => x.trim()).filter(Boolean);
  // "Old Woking, Woking": the town said twice
  while (parts.length > 1 && parts[parts.length - 2].toLowerCase().endsWith(parts[parts.length - 1].toLowerCase()) && !/^\d/.test(parts[parts.length - 1])) parts.pop();
  const last = parts[parts.length - 1] ?? '';
  if (/^\d/.test(last) || STREET.test(last)) {
    const town = townFor(p, district);
    if (town && !last.toLowerCase().endsWith(town.toLowerCase())) parts.push(town);
  }
  return `${parts.join(', ')}${pc ? ` ${pc}` : ''}${follow}`;
}

const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const nth = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
export const floorPhrase = (floor: number | null | undefined) => (floor == null ? null : floor < 0 ? 'basement' : floor === 0 ? 'ground floor' : `${nth(floor)} floor`);

/** "En-suite Studio (shared kitchen)", "Room in shared house", "2-Bed Flat": the kind of home, without floor or furnishing. */
export function mailType(p: Property, checks: Pick<Checks, 'accommodation'>): string {
  const raw = p.property_type?.trim() ?? '';
  const kind = checks.accommodation;
  const setByHand = kind && !kind.estimated ? kind.type : null;
  const t = raw.toLowerCase();
  const beds = /(\d+)\s*-?\s*bed(?:room)?s?\b/.exec(t)?.[1] ?? (p.bedrooms ? String(p.bedrooms) : null);
  const studio = /\b(studio|bedsit)\b/.test(t) || (!raw && p.bedrooms === 0);
  const ensuite = /en[- ]?suite/.test(t);
  if (studio) {
    if (setByHand === 'self_contained' || /self[- ]?contained/.test(t)) return 'Self-Contained Studio';
    if (setByHand === 'shared_kitchen' || ensuite) return 'En-suite Studio (shared kitchen)';
    return 'Studio';
  }
  if (/\broom\b/.test(t) || (/\bhmo\b/.test(t) && !beds)) {
    if (ensuite) return setByHand === 'self_contained' ? 'En-suite Room' : 'En-suite Room (shared kitchen)';
    return 'Room in shared house';
  }
  if (beds) {
    const what = /\b(flat|house|maisonette|bungalow|apartment|duplex|annexe?)\b/.exec(t)?.[1];
    return `${beds}-Bed${what ? ` ${what[0].toUpperCase()}${what.slice(1)}` : ''}${setByHand === 'shared_kitchen' ? ' (shared kitchen)' : ''}`;
  }
  return raw || 'Home';
}

/** "Electricity & water", "Electricity", "-": what the rent includes. */
export function mailBills(p: Pick<Property, 'bills_included' | 'bills'>): string {
  let list = (p.bills_included ?? []).map((b) => (BILLS_LABEL[b as keyof typeof BILLS_LABEL] ?? b).toLowerCase());
  // "Electric Included" written on the listing, before bills were ticked one by one; "Exc. ..." and "TBC" say nothing is in
  const said = p.bills ?? '';
  if (!list.length && /\binc(?:l|luded?|luding)?\b/i.test(said) && !/\b(?:exc|excl|excluding|not|no)\b/i.test(said)) {
    if (/\ball\b/i.test(said)) return 'All bills';
    list = [['electric', 'electricity'], ['gas', 'gas'], ['water', 'water'], ['council tax', 'council tax'], ['internet', 'internet'], ['wi-?fi', 'internet']]
      .filter(([w]) => new RegExp(`\\b${w}`, 'i').test(said)).map(([, x]) => x);
  }
  list = [...new Set(list)].sort();
  if (!list.length) return '-';
  const words = list.length > 1 ? `${list.slice(0, -1).join(', ')} & ${list[list.length - 1]}` : list[0];
  return words[0].toUpperCase() + words.slice(1);
}

// ── Rows and sections ──────────────────────────────────────────────

export interface MailRow {
  address: string;
  type: string;
  bills: string;
  rent: number;
  rate: MailRate;
  /** a link to its photos or video, when there is one */
  photos: string | null;
  homes: Sendable[];
}
export interface MailSection { heading: string; london: boolean; rows: MailRow[]; homes: number }
export interface MailDoc {
  sections: MailSection[];
  homes: Sendable[];
  rows: number;
  /** a home over the LHA is in it: the LHA rate column shows instead of Benefits */
  mixed: boolean;
  /** every home is on the 1 bed rate, so "the 1-bed LHA rate" is true */
  oneBedRate: boolean;
  /** every home can be moved into today */
  allNow: boolean;
  /** every home's supplier is one the owner has said needs no deposit or RIA */
  noDeposit: boolean;
}

const UNIT = /^(flat|unit|room|studio|apartment|apt)\s+([0-9]{1,4}[a-z]?|[a-z])\s*,\s*(.+)$/i;
const BARE_COUNTY = new Set(['Hertfordshire', 'Surrey', 'Berkshire', 'West Sussex', 'Kent']);

/** "1, 3 and 5"; three or more in a row become "1 to 6". */
export function unitWords(ids: string[]): string {
  const sorted = [...new Set(ids)].sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0) || a.localeCompare(b));
  const runs: string[][] = [];
  for (const id of sorted) {
    const run = runs[runs.length - 1], prev = run?.[run.length - 1];
    if (prev && /^\d+$/.test(prev) && /^\d+$/.test(id) && Number(id) === Number(prev) + 1) run.push(id); else runs.push([id]);
  }
  const parts = runs.flatMap((r) => (r.length > 2 ? [`${r[0]} to ${r[r.length - 1]}`] : r));
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
}

/** The heading a home sits under, and whether that is a London borough. */
export function sectionOf(s: Pick<Sendable, 'property' | 'borough' | 'place'>): { heading: string; london: boolean } {
  if (s.borough) return { heading: s.borough, london: true };
  const p = s.property;
  const council = councilOfProperty(p);
  if (council && council.county === null) return { heading: council.name, london: true };
  const county = countyOf(p);
  if (!county) return { heading: s.place, london: false };
  if (BARE_COUNTY.has(county)) return { heading: county, london: false };
  const town = council && council.name !== county && !council.name.includes(',') ? council.name
    : p.area?.trim() || (POSTCODE_PLACES[districtOfProperty(p) ?? ''] ?? '').split(',')[0].trim();
  return { heading: town && town !== county ? `${county} (${town})` : county, london: false };
}

// only a web link: anything else pasted there never becomes a link in an email
const photosOf = (p: Property) => [p.media_url, ...(p.photo_urls ?? [])].map((x) => x?.trim() ?? '').find((x) => /^https?:\/\//i.test(x)) ?? null;
const same = <T,>(xs: T[]): T | null => (xs.every((x) => x === xs[0]) ? xs[0] ?? null : null);

/** A list of homes laid out as the mailer prints it. Homes with no rent or LHA rate known are left out (they are held
 *  back before this). */
export function mailDoc(items: Sendable[], opts: { today?: string; noDepositProviders?: string[] } = {}): MailDoc {
  const today = opts.today ?? todayIso();
  const sections = new Map<string, MailSection>();
  const groups = new Map<string, { section: string; unit: string | null; rest: string; ids: string[]; homes: Sendable[]; rent: number; rate: MailRate; type: string; bills: string }>();
  const homes: Sendable[] = [];
  for (const s of items) {
    const rate = mailRate(s.property, s.checks);
    const rent = s.checks.lha?.rent ?? s.property.rent_pcm;
    if (!rate || rent == null) continue;
    homes.push(s);
    const { heading, london } = sectionOf(s);
    if (!sections.has(heading)) sections.set(heading, { heading, london, rows: [], homes: 0 });
    sections.get(heading)!.homes += 1;
    const address = mailAddress(s.property);
    const u = UNIT.exec(address);
    const type = mailType(s.property, s.checks), bills = mailBills(s.property);
    const from = s.property.available_from && s.property.available_from > today ? s.property.available_from : '';
    // homes with no number of their own keep their floor apart: they could be anywhere in the building
    const k = [heading, u ? u[1].toLowerCase() : '', (u ? u[3] : address).toLowerCase(), type, rent, bills, rate.rate, rate.family ?? '', from, s.property.female_only ? 'w' : '',
      s.property.landlord_criteria?.min_age ?? '', u ? '' : s.property.floor ?? ''].join('|');
    const g = groups.get(k) ?? { section: heading, unit: u?.[1] ?? null, rest: u ? u[3] : address, ids: [], homes: [], rent, rate, type, bills };
    if (u) g.ids.push(u[2]);
    g.homes.push(s);
    groups.set(k, g);
  }
  for (const g of groups.values()) {
    const ps = g.homes.map((h) => h.property);
    const unit = g.unit ? g.unit[0].toUpperCase() + g.unit.slice(1).toLowerCase() : '';
    const many = new Set(g.ids).size > 1;
    const floor = same(ps.map((p) => p.floor ?? null)), furnished = same(ps.map((p) => p.furnished?.trim() || null));
    const from = ps[0].available_from && ps[0].available_from > today ? ps[0].available_from : null;
    const minAge = ps[0].landlord_criteria?.min_age ?? null;
    const extras = [
      floorPhrase(floor), floor !== null && floor > 0 && same(ps.map((p) => p.lift ?? null)) ? 'lift' : null,
      furnished ? lowerFirst(furnished) : null,
      g.rate.family ? `for families on the ${g.rate.family}-bed rate` : null,
      ps[0].female_only ? 'women only' : null,
      minAge ? `for ages ${minAge} and over` : null,
      from ? `available from ${shortDate(from)}` : null,
      !g.unit && g.homes.length > 1 ? `${g.homes.length} available` : null,
    ].filter(Boolean);
    sections.get(g.section)!.rows.push({
      address: g.unit ? `${unit}${many ? 's' : ''} ${unitWords(g.ids)}, ${g.rest}` : g.rest,
      type: [g.type, ...extras].join(', '), bills: g.bills, rent: g.rent, rate: g.rate, photos: photosOf(ps[0]), homes: g.homes,
    });
  }
  const list = [...sections.values()].sort((a, b) => Number(b.london) - Number(a.london) || a.heading.localeCompare(b.heading));
  for (const s of list) s.rows.sort((a, b) => a.rent - b.rent || a.address.localeCompare(b.address, 'en', { numeric: true }));
  const rows = list.flatMap((s) => s.rows);
  const ok = new Set(opts.noDepositProviders ?? []);
  return {
    sections: list, homes, rows: rows.length,
    mixed: rows.some((r) => overLha(r.rate.gap)),
    oneBedRate: rows.length > 0 && rows.every((r) => r.rate.size === 1),
    allNow: homes.every((s) => !s.property.available_from || s.property.available_from <= today),
    noDeposit: homes.length > 0 && homes.every((s) => !!s.property.provider_id && ok.has(s.property.provider_id)),
  };
}

// ── The words round it ─────────────────────────────────────────────

const REACH_OUT = 'Please feel free to reach out if you have any clients who may be suitable and we will be happy to assist.';

export interface MailWords {
  /** the officer's or agent's name: one person is greeted by first name, several with Hello */
  greeting?: string | null;
  /** one home, for officers whose clients it suits */
  one?: boolean;
  /** the borough a shorter list is for */
  borough?: string | null;
  /** a line of the sender's own, after the greeting */
  note?: string | null;
}

export const greetingLine = (name: string | null | undefined) => {
  const first = name?.trim().split(/\s+/)[0];
  return first ? `Hi ${first},` : 'Hello,';
};

/** The paragraph under the greeting: only what is true of every home in the list. */
export function introText(d: MailDoc, w: MailWords = {}): string {
  const available = d.homes.length === 1 || w.one ? 'property' : 'properties';
  if (w.one) return `Please find below an available ${available} that could suit a client you have referred to us.${d.mixed ? '' : ` The rent is at or below the LHA rate for the area${d.noDeposit ? ', with no deposit or RIA required' : ''}.`}`;
  const lead = `Please find our latest available ${available}${w.borough ? ` in and around ${w.borough}` : ''} below`;
  if (d.mixed) return `${lead}, grouped by area. Each rent is shown next to the LHA rate for its area, so you can quickly see what suits your clients. ${REACH_OUT}`;
  return `${lead}. All units accept DSS/Universal Credit tenants, ${d.noDeposit ? 'with no deposit or RIA required, ' : ''}and rents are at or below the ${d.oneBedRate ? '1-bed ' : ''}LHA rate for each area. ${REACH_OUT}`;
}

export function closingText(d: MailDoc, w: MailWords = {}): string {
  const now = d.allNow ? (w.one ? 'It is available now' : 'Units are available now') : w.one ? 'It is available from the date shown' : 'Units are available now unless a date is shown';
  return `${now} and viewings can be arranged at short notice. Just reply with the client's name, age, benefits and household size.`;
}

/** The subject line. Every list carries the same one, so officers know it at a glance; one home says what it is. */
export function mailSubject(d: MailDoc, w: MailWords = {}): string {
  const row = d.sections[0]?.rows[0];
  if (w.one && row) return `Keel Lettings - ${row.type.split(',')[0]} in ${d.sections[0].heading}, ${moneyExact(row.rent)} a month`;
  return `Keel Lettings - Available units${w.borough ? ` in and around ${w.borough}` : ''}`;
}

// ── The signature ──────────────────────────────────────────────────

export interface SignatureDetails { name: string; role: string; business: string; phone: string; email: string; website: string; address: string; companyNumber: string; credentials: string[] }

/** Who signs: the person's name and job title, and the business details from Team settings. Blank ones are left out. */
export function signatureDetails(name: string | null | undefined, email: string | null | undefined, s: AppSettings = activeSettings()): SignatureDetails {
  const t = (x: string | null | undefined) => (x ?? '').trim();
  return {
    name: t(name), role: t(s.jobTitle), business: t(s.invoice.businessName) || 'Keel Lettings', phone: t(s.invoice.phone), email: t(email) || t(s.invoice.email),
    website: t(s.business.website), address: t(s.invoice.address).split(/\n+/).map((x) => x.trim()).filter(Boolean).join(', '), companyNumber: t(s.invoice.companyNumber), credentials: credentialLines(s.business),
  };
}

// ── HTML, for Outlook ──────────────────────────────────────────────

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const FONT = 'font-family:Calibri,Carlito,sans-serif;font-size:11pt;color:rgb(0,0,0)';
const SMALL = 'font-family:Calibri,Carlito,sans-serif;font-size:9pt;color:rgb(102,102,102)';
const ARIAL = 'font-family:Arial,Helvetica,sans-serif';
const para = (html: string) => `<p style="margin-top:1em;margin-bottom:1em;${FONT}">${html}</p>`;
type Align = 'left' | 'center' | 'right';
interface Column { name: string; width: number; align: Align; cell: (r: MailRow) => string }

const COLUMNS = (mixed: boolean): Column[] => {
  const address = (r: MailRow) => `${esc(r.address)}${r.photos ? `<div style="${SMALL}"><a href="${esc(r.photos)}" style="color:rgb(30,95,217)">Photos</a></div>` : ''}`;
  return mixed ? [
    { name: 'Address', width: 37, align: 'left', cell: address },
    { name: 'Type', width: 23, align: 'left', cell: (r) => esc(r.type) },
    { name: 'Bills', width: 10, align: 'left', cell: (r) => esc(r.bills) },
    { name: 'LHA rate', width: 16, align: 'right', cell: (r) => `${moneyExact(r.rate.rate)}<div style="${SMALL}">${esc(againstWords(r.rate))}</div>` },
    { name: 'Monthly Rent', width: 14, align: 'right', cell: (r) => `<b>${moneyExact(r.rent)}</b>` },
  ] : [
    { name: 'Address', width: 44, align: 'left', cell: address },
    { name: 'Type', width: 26, align: 'left', cell: (r) => esc(r.type) },
    { name: 'Bills', width: 12, align: 'left', cell: (r) => esc(r.bills) },
    { name: 'Benefits', width: 8, align: 'center', cell: () => 'Yes' },
    { name: 'Monthly Rent', width: 10, align: 'right', cell: (r) => `<b>${moneyExact(r.rent)}</b>` },
  ];
};

/** The narrowest the tables go before a phone shrinks the whole email to fit. */
export const mailMinWidth = (mixed: boolean) => (mixed ? 600 : 760);

function tableHtml(rows: MailRow[], mixed: boolean): string {
  const cols = COLUMNS(mixed);
  const inner = (c: Column, html: string) => `<div style="text-align:${c.align};${FONT}">${html}</div>`;
  const head = cols.map((c) => `<th style="text-align:${c.align};border-bottom:1px solid rgb(204,204,204);background-color:rgb(238,238,238);padding:5px 8px;width:${c.width}%">${inner(c, `<b>${c.name}</b>`)}</th>`).join('');
  const body = rows.map((r, i) => `<tr${i % 2 ? ' style="background-color:rgb(250,250,250)"' : ''}>${cols.map((c) =>
    `<td style="text-align:${c.align};border-bottom:1px solid rgb(238,238,238);padding:5px 8px;vertical-align:middle">${inner(c, c.cell(r))}</td>`).join('')}</tr>`).join('');
  // Phones shrink an email to its widest table rather than squash it: as narrow as the rent column can go without a rent
  // running into the edge. Outlook on a computer uses the full width.
  return `<table style="width:100%;min-width:${mailMinWidth(mixed)}px;table-layout:fixed;border-collapse:collapse;border-spacing:0px"><tbody><tr>${head}</tr>${body}</tbody></table>`;
}

/** The signature as Outlook shows it: logo, a gold bar, who, how to reach them, then the credentials. */
export function signatureHtml(d: SignatureDetails, logo: string | null): string {
  const line = (k: string, html: string) => `<tr><td style="padding-right:10px;${ARIAL};font-size:13px;line-height:1.7;color:rgb(10,35,66)"><b>${k}</b></td><td style="${ARIAL};font-size:13px;line-height:1.7;color:rgb(74,85,99)">${html}</td></tr>`;
  const site = d.website.replace(/^https?:\/\//, '');
  const lines = [
    d.phone ? line('T', esc(d.phone)) : '',
    d.email ? line('E', `<a href="mailto:${esc(d.email)}" style="color:rgb(74,85,99);text-decoration:none">${esc(d.email)}</a>`) : '',
    site ? line('W', `<a href="https://${esc(site)}" style="color:rgb(30,95,217);text-decoration:none"><b>${esc(site)}</b></a>`) : '',
  ].join('');
  const small = [
    d.credentials.length ? `<div style="${ARIAL};font-size:11px;line-height:1.5;color:rgb(85,85,85)">${esc(d.credentials.join(' · '))}</div>` : '',
    d.companyNumber ? `<div style="padding-top:6px;${ARIAL};font-size:10px;line-height:1.5;color:rgb(138,148,163)">${esc(d.business)} · Company No. ${esc(d.companyNumber)} · Registered in England and Wales.</div>` : '',
  ].join('');
  return `<table style="border-collapse:collapse;border-spacing:0px"><tbody><tr>${logo ? `<td style="padding-right:22px;vertical-align:middle;width:180px"><img src="${esc(logo)}" width="180" alt="${esc(d.business)}" style="display:block;border:0;width:180px;height:auto"></td>` : ''}`
    + '<td style="line-height:0;font-size:0px;background-color:rgb(217,169,49);width:3px">&nbsp;</td><td style="padding-left:20px;vertical-align:middle">'
    + `${d.name ? `<div style="${ARIAL};font-size:19px;line-height:1.2;font-weight:bold;color:rgb(10,35,66)">${esc(d.name)}</div>` : ''}`
    + `<div style="padding-bottom:10px;${ARIAL};font-size:13px;line-height:1.4;color:rgb(30,95,217)"><b>${esc([d.role, d.business.replace(/\s+(?:Ltd|Limited)\.?$/i, '')].filter(Boolean).join(', '))}</b></div>`
    + `${lines ? `<table style="border-collapse:collapse;border-spacing:0px"><tbody>${lines}</tbody></table>` : ''}`
    + `${d.address ? `<div style="padding-top:8px;${ARIAL};font-size:12px;line-height:1.5;color:rgb(74,85,99)">${esc(d.address)}</div>` : ''}</td></tr></tbody></table>`
    + `${small ? `<div style="margin-top:14px;padding-top:10px;border-top:1px solid rgb(227,232,239);max-width:560px">${small}</div>` : ''}`;
}

export const STOP_LINE = 'Not the right person, or rather not have these? Reply STOP and we will take you off the list.';

export interface MailOptions extends MailWords {
  signature?: SignatureDetails | null;
  /** where the logo comes from: "cid:keel-logo" when it goes with the email, a link in the preview */
  logo?: string | null;
  /** several people who did not ask for this one: a way to stop */
  stop?: boolean;
  /** lines under the table for one home: safety papers, photo links */
  extra?: string[];
}

/** The whole email as HTML, inline styles only. Without `signature` it stops at "Kind regards,": Outlook adds its own. */
export function mailHtml(d: MailDoc, o: MailOptions = {}): string {
  const sections = d.sections.map((s) => `<p style="margin:14px 0px 2px;${FONT}"><b>${esc(s.heading)}</b></p>${tableHtml(s.rows, d.mixed)}`).join('');
  const link = (x: string) => esc(x).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" style="color:rgb(30,95,217)">${u}</a>`);
  return [
    para(esc(greetingLine(o.greeting))),
    o.note?.trim() ? o.note.trim().split(/\n{2,}/).map((x) => para(esc(x).replace(/\n/g, '<br>'))).join('') : '',
    para(esc(introText(d, o))),
    para(`<b>${d.homes.length === 1 ? 'PROPERTY' : 'PROPERTIES'} AVAILABLE</b>`),
    sections,
    ...(o.extra ?? []).map((x) => para(link(x))),
    para(esc(closingText(d, o))),
    para('Kind regards,'),
    o.signature ? signatureHtml(o.signature, o.logo ?? null) : '',
    o.stop ? `<p style="margin-top:14px;margin-bottom:0px;${SMALL}">${esc(STOP_LINE)}</p>` : '',
  ].join('');
}

// ── Plain text, for email apps and WhatsApp ────────────────────────

const rowLines = (r: MailRow, mixed: boolean, bold: (s: string) => string) => [
  bold(r.address),
  `${r.type}${r.bills !== '-' ? `, ${lowerFirst(r.bills)} included` : ''}`,
  `${moneyExact(r.rent)} a month${mixed ? ` (LHA ${moneyExact(r.rate.rate)}, ${againstWords(r.rate)})` : ''}`,
  ...(r.photos ? [`Photos: ${r.photos}`] : []),
];

/** The same email in plain text, a short block for each row. */
export function mailText(d: MailDoc, o: MailOptions = {}): string {
  const lines: string[] = [greetingLine(o.greeting), ''];
  if (o.note?.trim()) lines.push(o.note.trim(), '');
  lines.push(introText(d, o), '', `${d.homes.length === 1 ? 'PROPERTY' : 'PROPERTIES'} AVAILABLE`);
  for (const s of d.sections) { lines.push('', s.heading.toUpperCase()); for (const r of s.rows) lines.push('', ...rowLines(r, d.mixed, (x) => x)); }
  for (const x of o.extra ?? []) lines.push('', x);
  lines.push('', closingText(d, o), '', 'Kind regards,');
  const g = o.signature;
  if (g) {
    lines.push(...[g.name, [g.role, g.business].filter(Boolean).join(', '), [g.phone, g.email].filter(Boolean).join(' · '), g.website.replace(/^https?:\/\//, ''), ...g.credentials].filter(Boolean));
  }
  if (o.stop) lines.push('', STOP_LINE);
  return lines.join('\n');
}

/** For WhatsApp: area headings and addresses in bold, the same rows. */
export function mailWhatsApp(d: MailDoc, o: MailOptions & { myName?: string | null } = {}): string {
  const lines: string[] = [greetingLine(o.greeting), ''];
  if (o.note?.trim()) lines.push(o.note.trim(), '');
  lines.push(introText(d, o));
  for (const s of d.sections) { lines.push('', `*${s.heading.toUpperCase()}*`); for (const r of s.rows) lines.push('', ...rowLines(r, d.mixed, (x) => `*${x}*`)); }
  for (const x of o.extra ?? []) lines.push('', x);
  lines.push('', closingText(d, o), '', `${o.myName?.trim() ? `${o.myName.trim()}, ` : ''}Keel Lettings`);
  const creds = credentialLines();
  if (creds.length) lines.push(creds.join(' · '));
  lines.push('Not the right person? Reply STOP and we will not message you again.');
  return lines.join('\n');
}

/** The largest homes count first: what the summary chart on the Mailer shows for each area. */
export interface AreaFigures { heading: string; london: boolean; homes: number; low: number; high: number; within: number; over: number }
export const areaFigures = (d: MailDoc): AreaFigures[] => d.sections.map((s) => {
  const rents = s.rows.map((r) => r.rent);
  const over = s.rows.filter((r) => overLha(r.rate.gap)).reduce((n, r) => n + r.homes.length, 0);
  return { heading: s.heading, london: s.london, homes: s.homes, low: Math.min(...rents), high: Math.max(...rents), within: s.homes - over, over };
});
