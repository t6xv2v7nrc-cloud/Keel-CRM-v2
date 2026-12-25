// The Mailer (Step 7 of the update brief): property alerts and borough digests to housing officers, written and
// checked by Keel, so a bad property or a bad address cannot go out by accident.
//
//   What goes   every available property not marked not ready by hand (`sendBlockers`; the suppliers see to the
//               safety checks), with a known LHA area and rent, and only once the LHA rates are the gov.uk ones: an
//               email to a council never quotes built-in figures. One over LHA can go too (the owner's call): it is
//               marked red, the email says how far over, and a digest only takes it when included by hand.
//   Alerts      one property each, only to the officers of nominated clients it fits (the matching rules).
//   Digests     one borough a month, 5 to 8 sendable properties at most; anyone who had a bulk email or digest in
//               the last 30 days is flagged and left unticked.
//   Full list   every sendable property at once (or one borough's), by area, as one email, one WhatsApp or a
//               spreadsheet; recorded as a bulk send, under the same rules as a digest.
//   Who         only through `mailingList` (no left, on leave, opted out, bounced or not opted in; a shared mailbox
//               replaces personal emails). London officers never get out-of-London stock unless it is included by
//               hand, and then it is marked.
//   Wording     the Keel mailer layout (mailerFormat.ts): a table per area, the real LHA beside each rent when any is
//               over it, Keel's credentials, a way to stop. Never a client's name, never anything about incentives.

import type { Applicant, Property } from './types';
import type { MailingList, OfficerRecord, OfficerSend } from './councils';
import { boroughOf, bulkSendsIn30, focusRank, mailingList, recordFor } from './councils';
import { checksFor, floorWords, sendBlockers } from './propertyChecks';
import type { Checks } from './propertyChecks';
import { lhaAreaFor, lhaSizeOf, lhaVerified, overLha } from './lha';
import { activeSettings } from './settings';
import { availabilityOf, daysSinceConfirmed } from './recheck';
import { againstWords, mailAddress, mailBills, mailRate, mailType } from './mailerFormat';
import { councilOfOfficer, councilOfProperty, isLondonCouncil } from './councilPlaces';
import type { RuledMatch } from './matchRules';
import { csvCell, fromHousingOfficer } from './money';
import { officersFrom } from './officers';
import { areNeighbours, boroughFromDistrict, canonicalBorough, districtOf, LONDON_BOROUGHS } from './london';
import { money, shortDate } from './format';
import { todayIso } from './calls';

export const DIGEST_MIN = 5;
export const DIGEST_MAX = 8;

export interface Sendable {
  property: Property;
  checks: Checks;
  /** why it cannot go out; empty means it can */
  blockers: string[];
  /** the London borough it is in, if any */
  borough: string | null;
  /** "[Harrow]" in the subject: its borough, else its area or LHA area */
  place: string;
  /** the rent is at least £1 over the LHA for its size there (sent marked red) */
  over: boolean;
  /** its LHA area is still marked TBC on the property, so the rate printed is Keel's estimate from its postcode */
  lhaGuess: boolean;
}

/** Held back because Keel does not know if it is a room, a studio or a flat, so not which LHA rate it is judged by. */
export const NO_TYPE = 'Kind of home not known: set its type';
/** Notes that mean an address must never be advertised (a confidential or refuge address). */
const NOT_ADVERTISED = /\bconfidential\b|\bDV\b|\bdomestic (?:abuse|violence)\b|\bnot (?:to )?be advertised\b|\b(?:do not|don't|never) advertise\b/i;

/** Whether the Mailer can send at all: only with the gov.uk LHA rates loaded. */
export function mailerReady(): { ok: boolean; why: string | null } {
  return lhaVerified() ? { ok: true, why: null }
    : { ok: false, why: 'The LHA rates in use are the built-in ones, not checked against gov.uk. Load the gov.uk rates in Team settings, under LHA rates, and the Mailer opens.' };
}

const boroughOfProperty = (p: Pick<Property, 'borough' | 'postcode' | 'address_line'>) => {
  const b = canonicalBorough(p.borough) ?? boroughFromDistrict(districtOf(p.postcode ?? '') ?? districtOf(p.address_line));
  return b && LONDON_BOROUGHS.has(b) ? b : null;
};

/** Every available property, with whether it can be sent and why not. */
export function sendables(properties: Property[], today = todayIso()): Sendable[] {
  return properties.filter((p) => p.status === 'void').map((property) => {
    const checks = checksFor(property, today);
    const blockers = sendBlockers(checks);
    const private_ = NOT_ADVERTISED.exec(property.notes ?? '')?.[0];
    if (private_) blockers.push(`Its notes say "${private_.trim()}": not for advertising`);
    if (!checks.lha) blockers.push(!lhaSizeOf(property) ? NO_TYPE : lhaAreaFor(property) ? 'No LHA rate for its size: check its bedrooms' : 'LHA area not known: set its LHA area on the property');
    else if (checks.lha.rent === null) blockers.push('Rent not known as a monthly figure');
    if (activeSettings().availability.holdBack && availabilityOf(property, today) === 'long') blockers.push(`Not confirmed as available for ${daysSinceConfirmed(property, today)} days: ask the supplier`);
    const borough = boroughOfProperty(property);
    const place = borough ?? (property.area && !/^london$/i.test(property.area) ? property.area : null) ?? canonicalBorough(property.borough) ?? checks.lha?.area.brma ?? 'Outside London';
    return { property, checks, blockers, borough, place, over: overLha(mailRate(property, checks)?.gap ?? null), lhaGuess: /\bTBC\b/i.test(property.lha_area ?? '') };
  }).sort((x, y) => Number(x.over) - Number(y.over));
}

/** "1 bed flat", "Studio, shared kitchen", "HMO room": the kind of place only when set by hand, never a guess */
export function typeWords(p: Pick<Property, 'property_type' | 'bedrooms'>, checks: Pick<Checks, 'accommodation'>): string {
  const base = p.property_type?.trim() || (p.bedrooms ? `${p.bedrooms} bed` : p.bedrooms === 0 ? 'Studio' : 'Property');
  const kind = checks.accommodation && !checks.accommodation.estimated ? checks.accommodation.type : null;
  if (kind === 'shared_kitchen' && !/shared/i.test(base)) return `${base}, shared kitchen`;
  if (kind === 'hmo_room' && !/hmo/i.test(base)) return `${base}, HMO room`;
  return base;
}

/** "available now" or "available 1 Nov 2026" */
export const availableWords = (p: Pick<Property, 'available_from'>, today = todayIso()) =>
  !p.available_from || p.available_from <= today ? 'available now' : `available ${shortDate(p.available_from)}`;

/** "Gas safety to 1 May 2027 · EICR to 1 Feb 2029 · EPC C (71) · No licence needed · Alarms checked 20 Sep 2026" */
export function complianceLine(p: Property): string {
  const parts = [
    p.no_gas ? 'No gas' : p.gas_expiry ? `Gas safety to ${shortDate(p.gas_expiry)}` : null,
    p.eicr_expiry ? `EICR to ${shortDate(p.eicr_expiry)}` : null,
    p.epc_rating ? `EPC ${p.epc_rating}${p.epc_sap ? ` (${p.epc_sap})` : ''}` : null,
    p.licence_no?.trim() ? `Licence ${p.licence_no.trim()}${p.licence_expiry ? ` to ${shortDate(p.licence_expiry)}` : ''}` : p.licence_needed === false ? 'No licence needed' : null,
    p.alarms_checked ? `Alarms checked ${shortDate(p.alarms_checked)}` : null,
    p.prs_property_id?.trim() ? `PRS property ID ${p.prs_property_id.trim()}` : null,
    p.prs_landlord_id?.trim() ? `PRS landlord ID ${p.prs_landlord_id.trim()}` : null,
  ];
  return parts.filter(Boolean).join(' · ');
}

const photosOf = (p: Property) => (p.photo_urls ?? []).map((x) => x.trim()).filter(Boolean).slice(0, 3);

/** What goes under the table when an email is about one home: its safety papers and photo links. */
export const oneHomeExtras = (p: Property): string[] => {
  const photos = photosOf(p);
  return [complianceLine(p) ? `Safety: ${complianceLine(p)}` : null, photos.length > 1 ? `Photos: ${photos.join(' ')}` : null].filter((x): x is string => x !== null);
};

// ── Who it goes to ─────────────────────────────────────────────────

/** When each officer named on clients last sent one (they count as opted in), for the mailing list. */
export function nominationsFrom(applicants: Applicant[]): (o: OfficerRecord) => string | null {
  const byEmail = new Map<string, string>(), byPhone = new Map<string, string>();
  const phoneKey = (p: string | null | undefined) => (p ?? '').replace(/\D/g, '').replace(/^44/, '0');
  for (const o of officersFrom(applicants)) {
    if (o.email) byEmail.set(o.email.toLowerCase(), o.latest);
    const d = phoneKey(o.phone);
    if (d.length >= 10) byPhone.set(d, o.latest);
  }
  return (o) => byEmail.get(o.email?.toLowerCase().trim() ?? '') ?? byPhone.get(phoneKey(o.phone)) ?? null;
}

/** Whether an officer works for a London council: by their email's council, else what their record says. */
export const londonOfficer = (o: OfficerRecord) => { const c = councilOfOfficer(o); return c ? isLondonCouncil(c) : LONDON_BOROUGHS.has(boroughOf(o) ?? ''); };
/** Whether an officer works for a borough (the same way). */
const worksFor = (o: OfficerRecord, borough: string) => (councilOfOfficer(o)?.name ?? boroughOf(o)) === borough;

export interface AlertRecipients {
  list: MailingList;
  /** officer clients it fits */
  clients: number;
  /** officers named on those clients but not on the officer list (add them on Councils) */
  notListed: string[];
  /** London officers held back because the property is outside Greater London */
  londonHeld: number;
}

/** The officers of nominated clients a property fits, through the mailing list. */
export function alertRecipients(s: Sendable, matches: RuledMatch[], officers: OfficerRecord[], opts: { today?: string; includeLondon?: boolean } = {}): AlertRecipients {
  const fits = matches.filter((m) => fromHousingOfficer(m.applicant));
  const records = new Map<string, OfficerRecord>();
  const nominated = new Map<string, string>();
  const notListed = new Set<string>();
  for (const m of fits) {
    const a = m.applicant;
    const rec = recordFor({ email: a.officer_email, phone: a.officer_phone }, officers);
    if (!rec) { notListed.add(a.officer_name?.trim() || a.officer_email?.trim() || 'An officer'); continue; }
    const id = String(rec.id);
    records.set(id, rec);
    const at = a.nominated_at ?? a.created_at;
    if (!nominated.has(id) || at > nominated.get(id)!) nominated.set(id, at);
  }
  let pool = [...records.values()];
  let londonHeld = 0;
  if (s.checks.london === false && !opts.includeLondon) {
    const keep = pool.filter((o) => !londonOfficer(o));
    londonHeld = pool.length - keep.length;
    pool = keep;
  }
  const list = mailingList(pool, { today: opts.today, nominatedFromClients: (o) => nominated.get(String(o.id)) ?? null });
  return { list, clients: fits.length, notListed: [...notListed], londonHeld };
}

/** Up to 8 sendable properties for a borough's digest: in the borough first, then next door; most under the LHA first.
 *  A London borough's digest leaves out anything outside Greater London, and any digest anything over LHA, unless
 *  included by hand (then over-LHA ones come after the rest). */
export const digestPicks = (borough: string, list: Sendable[], opts: { includeOutside?: boolean; includeOver?: boolean } = {}): Sendable[] =>
  boroughHomes(borough, list, opts).slice(0, DIGEST_MAX);

/** Every home a borough could be sent, in the same order: its own, next door, then outside London if included. */
export function boroughHomes(borough: string, list: Sendable[], opts: { includeOutside?: boolean; includeOver?: boolean } = {}): Sendable[] {
  const london = LONDON_BOROUGHS.has(borough);
  const ok = list.filter((s) => s.blockers.length === 0 && !(london && !opts.includeOutside && s.checks.london === false) && (opts.includeOver || !s.over));
  const own = ok.filter((s) => s.borough === borough).sort(byValue);
  const near = ok.filter((s) => s.borough && s.borough !== borough && areNeighbours(borough, s.borough)).sort(byValue);
  const rest = opts.includeOutside ? ok.filter((s) => s.checks.london === false).sort(byValue) : [];
  // a council outside London is offered its own homes first
  const theirs = london ? [] : ok.filter((s) => !s.borough && councilOfProperty(s.property)?.name === borough).sort(byValue);
  return [...new Set([...own, ...theirs, ...near, ...rest])];
}

export interface DigestRecipients { list: MailingList; /** had a bulk email or digest in the last 30 days: this would be another */ recent: Set<string> }

/** A borough's officers (or, with no borough, every officer), through the mailing list, and who has had a bulk send
 *  in the last 30 days. */
export function digestRecipients(borough: string | null, officers: OfficerRecord[], sends: OfficerSend[], opts: { today?: string; nominatedFromClients?: (o: OfficerRecord) => string | null } = {}): DigestRecipients {
  const today = opts.today ?? todayIso();
  const list = mailingList(borough ? officers.filter((o) => worksFor(o, borough)) : officers, { today, nominatedFromClients: opts.nominatedFromClients });
  const recent = new Set(list.to.filter(({ officer }) => bulkSendsIn30(officer, sends, today) >= 1).map(({ officer }) => String(officer.id)));
  return { list, recent };
}

// ── The full list: every sendable property at once ─────────────────

export interface AreaGroup { place: string; items: Sendable[] }
export interface FullList {
  groups: AreaGroup[];
  items: Sendable[];
  /** ready to send but left out: over LHA, outside Greater London (each until included) */
  leftOver: number;
  leftOutside: number;
}

const byValue = (x: Sendable, y: Sendable) => Number(x.over) - Number(y.over) || (x.checks.gap ?? 0) - (y.checks.gap ?? 0) || x.property.address_line.localeCompare(y.property.address_line);

/** Every property ready to send (or one borough's), by area: London boroughs first (focus boroughs first), then the
 *  rest; most under the LHA first in each. Over LHA only when included (marked red, after the rest of its area);
 *  outside Greater London only when included, as London officers never get it by default. */
export function fullList(list: Sendable[], opts: { borough?: string | null; includeOver?: boolean; includeOutside?: boolean } = {}): FullList {
  const ready = list.filter((s) => s.blockers.length === 0 && (!opts.borough || s.borough === opts.borough));
  const outside = (s: Sendable) => s.checks.london === false;
  const leftOver = ready.filter((s) => s.over && !opts.includeOver && (opts.includeOutside || !outside(s))).length;
  const leftOutside = ready.filter((s) => outside(s) && !opts.includeOutside && (opts.includeOver || !s.over)).length;
  const kept = ready.filter((s) => (opts.includeOver || !s.over) && (opts.includeOutside || !outside(s)));
  const groups = new Map<string, Sendable[]>();
  for (const s of kept) { const k = s.borough ?? s.place; groups.set(k, [...(groups.get(k) ?? []), s]); }
  const rank = (g: AreaGroup) => (g.items[0].borough ? focusRank(g.place) : 3);
  const sorted = [...groups].map(([place, items]) => ({ place, items: items.sort(byValue) }))
    .sort((a, b) => rank(a) - rank(b) || a.place.localeCompare(b.place));
  return { groups: sorted, items: sorted.flatMap((g) => g.items), leftOver, leftOutside };
}

/** The full list as a spreadsheet: what an email would say, a row each. Never clients, providers or incentives. */
export function fullListCsv(items: Sendable[], today = todayIso()): string {
  const rows: Array<Array<string | number | null>> = [
    ['Number', 'Area', 'Address', 'Postcode', 'Type', 'Rent pcm', 'Bills included', 'LHA area', 'LHA rate pcm', 'Against the LHA', 'Available', 'Floor', 'Furnished', 'Safety', 'Photos'],
    ...items.map((s, i) => {
      const p = s.property, c = s.checks;
      const rent = c.lha?.rent ?? p.rent_pcm;
      const r = mailRate(p, c);
      return [
        i + 1, s.place, mailAddress(p), p.postcode ?? '', mailType(p, c), rent != null ? rent.toFixed(2) : '', mailBills(p) === '-' ? '' : mailBills(p),
        c.lha?.area.brma ?? '', r ? r.rate.toFixed(2) : '', r ? againstWords(r) : '',
        availableWords(p, today).replace(/^available /, ''), floorWords(p.floor, p.lift) ?? '', p.furnished ?? '', complianceLine(p), photosOf(p).join(' '),
      ];
    }),
  ];
  return `\ufeff${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** Boroughs to offer a digest for: focus first, then the wish-list, then any with officers on the list. */
export function digestBoroughs(officers: OfficerRecord[]): string[] {
  const seen = new Set<string>();
  for (const o of officers) { const b = boroughOf(o); if (b) seen.add(b); }
  return [...seen].sort((a, b) => focusRank(a) - focusRank(b) || a.localeCompare(b));
}

/** An email link: one address in To, several in Bcc. Null when it would be too long for some mail apps (copy instead). */
export function mailtoFor(addresses: string[], m: { subject: string; body: string }): string | null {
  if (!addresses.length) return null;
  const enc = (x: string) => encodeURIComponent(x).replace(/%40/g, '@');
  const to = addresses.length === 1 ? enc(addresses[0]) : '';
  const bcc = addresses.length > 1 ? `bcc=${addresses.map(enc).join(',')}&` : '';
  const url = `mailto:${to}?${bcc}subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;
  return url.length > 1900 ? null : url;
}

/** For the old Keel Mailer's Restore data box: only sendable properties and officers on the mailing list. */
export function oldMailerBackup(items: Sendable[], list: Pick<MailingList, 'to'>): string {
  const props = items.filter((s) => s.blockers.length === 0).map((s) => ({
    address: mailAddress(s.property), borough: s.borough ?? s.place, type: mailType(s.property, s.checks), bills: mailBills(s.property),
    rent: s.checks.lha?.rent != null ? money(s.checks.lha.rent) : '-',
  }));
  const seen = new Set<string>();
  const officers = list.to.filter(({ address }) => !seen.has(address.toLowerCase()) && !!seen.add(address.toLowerCase()))
    .map(({ officer, address }) => ({ name: officer.send_to_mailbox?.trim() ? '' : officer.name ?? '', email: address, council: boroughOf(officer) ?? officer.council ?? '', full: false, sent: officer.last_sent_at ?? null }));
  return JSON.stringify({ keelMailer: 1, props, officers });
}
