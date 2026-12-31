// How things stand with each council, for the Councils map: who wrote last, when, how often, which clients they have
// sent, which homes Keel has there, and the one thing worth doing next. Read from the emails Outlook has (council_emails,
// 0046: who, when and the subject only), sends recorded in Keel, the officer list, clients and available properties.
// Pure: nothing is fetched or saved here.
//
//   waiting    they wrote last, in the last 30 days, and nobody has written back (a mailer is not writing back)
//   talking    they wrote in the last 30 days and Keel has answered
//   no_reply   Keel wrote in the last 30 days, nothing back yet
//   quiet      there has been contact, but none in 30 days
//   none       never contacted

import { COUNCILS } from '../data/councils';
import type { Council } from '../data/councils';
import type { Applicant, Property } from './types';
import type { CouncilScheme, OfficerRecord, OfficerSend } from './councils';
import { focusRank, statusOf, whyNotSendable } from './councils';
import { councilNamed, councilOfEmail, councilOfOfficer, councilOfProperty } from './councilPlaces';
import { plainSubject } from './councilMail';
import type { CouncilMailRow } from './councilMail';
import { domainOf, nameFromAddress } from './outlookMail';
import { mailboxKind } from './officerPaste';
import { hasOfficer, isHoused, receivedAt } from './search';
import { shortDate } from './format';
import { isoDay } from './calls';

export type CouncilState = 'waiting' | 'talking' | 'no_reply' | 'quiet' | 'none';
export const STATE_WORDS: Record<CouncilState, string> = {
  waiting: 'They wrote last', talking: 'Talking', no_reply: 'No answer yet', quiet: 'Gone quiet', none: 'Not contacted',
};
export const STATE_HINT: Record<CouncilState, string> = {
  waiting: 'An email from them in the last 30 days that nobody has answered',
  talking: 'They wrote in the last 30 days and you have answered',
  no_reply: 'You wrote in the last 30 days, nothing back yet',
  quiet: 'There has been contact, but none in the last 30 days',
  none: 'No emails, no officers who have been in touch',
};
export const STATES: CouncilState[] = ['waiting', 'talking', 'no_reply', 'quiet', 'none'];

export const RECENT_DAYS = 30;
export const WINDOW_DAYS = 90;
export const WEEKS = 12;

export interface FeedItem {
  at: string;
  kind: 'in' | 'out' | 'mailer' | 'auto' | 'bounce' | 'client';
  /** who it was: the officer's name or address */
  who: string;
  words: string;
  /** opens the email in Outlook */
  link: string | null;
  applicantId?: string;
}

export type NextKind = 'reply' | 'bounced' | 'add_contact' | 'send_list' | 'follow_up' | 'check_in' | 'introduce';
export interface NextStep { kind: NextKind; words: string }

export interface CouncilActivity {
  council: Council;
  focus: 0 | 1 | 2;
  state: CouncilState;
  /** "They wrote 2 days ago", "Emailed 14 Dec, no answer yet" */
  words: string;
  officers: OfficerRecord[];
  /** officers and mailboxes property emails may go to */
  sendable: OfficerRecord[];
  /** clients its officers have sent, ever, in the last 90 days, and housed */
  clients: number;
  recentClients: number;
  housed: number;
  homes: Property[];
  schemes: CouncilScheme[];
  /** in the last 90 days */
  sent: number;
  received: number;
  lastIn: string | null;
  lastOut: string | null;
  lastMailer: { at: string; subject: string | null } | null;
  /** 12 weeks, oldest first */
  weeks: Array<{ from: string; sent: number; received: number }>;
  feed: FeedItem[];
  bounced: string[];
  /** addresses there Keel has written to that are not on the officer list */
  unlisted: Unlisted[];
  next: NextStep | null;
}

export interface Unlisted {
  address: string;
  name: string | null;
  council: string | null;
  /** a team's mailbox Keel sends lists to (or a lettings, landlord or procurement one): it can go on the list as a mailbox */
  mailbox: boolean;
  sent: number;
  lists: number;
  last: string;
}

const DAY = 86_400_000;
const clean = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "today", "yesterday", "5 days ago", then the date */
export function agoWords(iso: string, now: number): string {
  const d = Math.floor(now / DAY) - Math.floor(Date.parse(iso) / DAY);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d <= 14 ? `${d} days ago` : shortDate(iso);
}

export interface ActivityInput {
  mail: CouncilMailRow[];
  officers: OfficerRecord[];
  applicants: Applicant[];
  properties: Property[];
  sends?: OfficerSend[];
  schemes?: CouncilScheme[];
  nominatedFromClients?: (o: OfficerRecord) => string | null;
  now?: number;
}

/** Sends recorded in Keel that Outlook does not show (copied, sent from an email app, or by someone not connected). */
export function recordedSends(sends: OfficerSend[], officers: OfficerRecord[], mail: CouncilMailRow[]): CouncilMailRow[] {
  const known = new Map(officers.map((o) => [String(o.id), o]));
  const inOutlook = new Set(mail.filter((m) => m.direction === 'sent').map((m) => `${m.address}|${m.at.slice(0, 10)}`));
  return sends.flatMap((s): CouncilMailRow[] => {
    const o = known.get(s.officer_id);
    // a WhatsApp send holds a phone number: the officer's council still counts
    const address = clean(s.address?.includes('@') ? s.address : o?.email);
    if (!address || inOutlook.has(`${address}|${s.sent_at.slice(0, 10)}`)) return [];
    return [{ message_id: `keel:${s.id}`, address, direction: 'sent', name: o?.name ?? null, at: s.sent_at, subject: s.subject ?? s.note, kind: s.kind === 'alert' ? 'email' : 'mailer', thread: null, link: null }];
  });
}

/** Addresses Keel has written to at councils that are not on the officer list: a team's mailbox can be added as one. */
export function unlistedAddresses(mail: CouncilMailRow[], officers: OfficerRecord[]): Unlisted[] {
  const listed = new Set(officers.flatMap((o) => [clean(o.email), clean(o.send_to_mailbox)]).filter(Boolean));
  const dead = new Set(mail.filter((m) => m.kind === 'bounce').map((m) => m.address));
  const out = new Map<string, Unlisted>();
  for (const m of mail) {
    if (m.direction !== 'sent' || listed.has(m.address) || dead.has(m.address)) continue;
    const u = out.get(m.address) ?? { address: m.address, name: null, council: councilOfEmail(m.address)?.name ?? null, mailbox: false, sent: 0, lists: 0, last: m.at };
    u.name ??= m.name;
    u.sent += 1;
    if (m.kind === 'mailer') u.lists += 1;
    if (m.at > u.last) u.last = m.at;
    out.set(m.address, u);
  }
  for (const u of out.values()) {
    const kind = mailboxKind(u.address, u.name?.includes(' ') && !/team|council|housing|lettings/i.test(u.name) ? u.name : null);
    u.mailbox = kind === 'procurement_mailbox' || (kind === 'team' && u.lists > 0);
    if (u.mailbox) u.name = null; else u.name ??= nameFromAddress(u.address);
  }
  return [...out.values()].sort((a, b) => Number(b.mailbox) - Number(a.mailbox) || (a.council ?? 'zzz').localeCompare(b.council ?? 'zzz') || a.address.localeCompare(b.address));
}

/** Every council, with how things stand. The ones Keel has nothing to do with yet come too (state "none"). */
export function councilActivity(input: ActivityInput): CouncilActivity[] {
  const now = input.now ?? Date.now();
  const today = isoDay(new Date(now));
  const { officers, applicants } = input;
  const mail = [...input.mail, ...recordedSends(input.sends ?? [], officers, input.mail)];
  const groups = <T,>(items: T[], of: (x: T) => Council | null) => {
    const m = new Map<string, T[]>();
    for (const x of items) { const c = of(x); if (c) { const list = m.get(c.name); if (list) list.push(x); else m.set(c.name, [x]); } }
    return m;
  };
  const byAddress = new Map<string, OfficerRecord>();
  for (const o of officers) for (const e of [o.send_to_mailbox, o.email]) if (e?.trim()) byAddress.set(clean(e), o);
  const mailBy = groups(mail, (m) => councilOfEmail(m.address, byAddress.get(m.address)?.council) ?? (byAddress.has(m.address) ? councilOfOfficer(byAddress.get(m.address)!) : null));
  const officersBy = groups(officers, councilOfOfficer);
  const homesBy = groups(input.properties.filter((p) => p.status === 'void'), councilOfProperty);
  const clientsBy = groups(applicants.filter(hasOfficer), (a) => councilOfEmail(a.officer_email, a.council) ?? councilNamed(a.council || a.referring_borough));
  const schemesBy = groups(input.schemes ?? [], (s) => councilNamed(s.council));
  const unlistedBy = groups(unlistedAddresses(mail, officers), (u) => councilNamed(u.council));
  const since = (days: number) => new Date(now - days * DAY).toISOString();
  const recent = since(RECENT_DAYS), window = since(WINDOW_DAYS);
  // weeks end today
  const weekEnd = Date.parse(`${today}T23:59:59.999Z`);

  return COUNCILS.map((council): CouncilActivity => {
    const rows = (mailBy.get(council.name) ?? []).slice().sort((a, b) => b.at.localeCompare(a.at));
    const mine = officersBy.get(council.name) ?? [];
    const theirs = clientsBy.get(council.name) ?? [];
    const homes = homesBy.get(council.name) ?? [];
    const sendable = mine.filter((o) => !whyNotSendable(o, { today, nominatedFromClients: input.nominatedFromClients?.(o) ?? null }));
    const inbound = rows.filter((r) => r.direction === 'received' && r.kind === 'email');
    // one email to several people there is one email
    const seen = new Set<string>();
    const outbound = rows.filter((r) => r.direction === 'sent' && !seen.has(r.message_id) && !!seen.add(r.message_id));
    const answers = outbound.filter((r) => r.kind === 'email');
    const lastIn = inbound[0]?.at ?? null, lastOut = outbound[0]?.at ?? null;
    const lastMailer = outbound.find((r) => r.kind === 'mailer');
    const lastClient = theirs.map(receivedAt).filter((x): x is string => !!x).sort().pop() ?? null;
    const everContact = lastIn ?? lastOut ?? lastClient ?? mine.map((o) => o.last_contact_at ?? o.last_sent_at).find(Boolean) ?? null;

    let state: CouncilState = 'none';
    if (lastIn && lastIn >= recent) state = answers[0] && answers[0].at > lastIn ? 'talking' : 'waiting';
    else if (lastOut && lastOut >= recent) state = 'no_reply';
    else if (everContact) state = lastClient && lastClient >= recent ? 'talking' : 'quiet';

    const latest = [lastIn, lastOut, lastClient].filter((x): x is string => !!x).sort().pop() ?? null;
    const words = state === 'waiting' ? `${whoOf(inbound[0])} wrote ${agoWords(lastIn!, now)}`
      : state === 'talking' ? (lastIn && lastIn >= recent ? `They wrote ${agoWords(lastIn, now)}, you answered` : `Sent a client ${agoWords(lastClient!, now)}`)
      : state === 'no_reply' ? `${outbound[0].kind === 'mailer' ? 'List sent' : 'Emailed'} ${agoWords(lastOut!, now)}, no answer yet`
      : state === 'quiet' ? (latest ? `Last contact ${agoWords(latest, now)}` : 'No recent contact')
      : homes.length ? `${plural(homes.length, 'home')} here, never contacted` : 'Not contacted yet';

    const weeks = Array.from({ length: WEEKS }, (_, i) => {
      const end = weekEnd - (WEEKS - 1 - i) * 7 * DAY, start = end - 7 * DAY;
      const within = (r: CouncilMailRow) => { const t = Date.parse(r.at); return t > start && t <= end; };
      return { from: new Date(start + 1).toISOString().slice(0, 10), sent: outbound.filter(within).length, received: inbound.filter(within).length };
    });

    const listedBounce = (a: string) => { const o = byAddress.get(a); return o && statusOf(o, today) === 'bounced'; };
    const bounced = [...new Set(rows.filter((r) => r.kind === 'bounce' && !listedBounce(r.address)
      // written to since without another notice: it works again
      && !rows.some((x) => x.address === r.address && x.direction === 'received' && x.kind === 'email' && x.at > r.at)).map((r) => r.address))];
    const unlisted = unlistedBy.get(council.name) ?? [];
    const feed: FeedItem[] = [
      ...inbound.map((r): FeedItem => ({ at: r.at, kind: 'in', who: whoOf(r), words: r.subject ?? 'No subject', link: r.link })),
      ...outbound.map((r): FeedItem => ({ at: r.at, kind: r.kind === 'mailer' ? 'mailer' : 'out', who: whoOf(r), words: r.subject ?? 'No subject', link: r.link })),
      ...rows.filter((r) => r.kind === 'bounce' || r.kind === 'auto').map((r): FeedItem => ({ at: r.at, kind: r.kind as 'bounce' | 'auto', who: r.kind === 'bounce' ? r.address : whoOf(r), words: r.subject ?? '', link: r.link })),
      ...theirs.map((a): FeedItem => ({ at: receivedAt(a) ?? a.created_at, kind: 'client', who: a.officer_name?.trim() || a.officer_email?.trim() || council.name, words: a.full_name, link: null, applicantId: a.id })),
    ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12);

    const next = nextStep({ state, inbound, outbound, bounced, homes: homes.length, sendable: sendable.length, unlisted, lastMailer: lastMailer?.at ?? null, now });
    return {
      council, focus: council.county === null ? focusRank(council.name) as 0 | 1 | 2 : 2, state, words, officers: mine, sendable,
      clients: theirs.length, recentClients: theirs.filter((a) => (receivedAt(a) ?? a.created_at) >= window).length, housed: theirs.filter(isHoused).length,
      homes, schemes: schemesBy.get(council.name) ?? [],
      sent: outbound.filter((r) => r.at >= window).length, received: inbound.filter((r) => r.at >= window).length,
      lastIn, lastOut, lastMailer: lastMailer ? { at: lastMailer.at, subject: lastMailer.subject } : null, weeks, feed, bounced, unlisted, next,
    };
  });
}

const URGENCY: Record<NextStep['kind'], number> = { reply: 0, add_contact: 1, send_list: 2, bounced: 3, follow_up: 4, check_in: 5, introduce: 6 };
/** Who needs something first: a reply owed, then homes with nobody to tell, then the rest; focus boroughs lead. */
export const byNeed = (a: CouncilActivity, b: CouncilActivity) =>
  (a.next ? URGENCY[a.next.kind] : 9) - (b.next ? URGENCY[b.next.kind] : 9) || a.focus - b.focus || b.homes.length - a.homes.length || a.council.name.localeCompare(b.council.name);

/** How many councils wrote last and are waiting: the count on More and on Councils. The same reading as the page's own, so
 *  the last RECENT_DAYS of emails are all it needs. */
export const councilsWaiting = (mail: CouncilMailRow[], officers: OfficerRecord[], sends: OfficerSend[], now = Date.now()): number =>
  (mail.length ? councilActivity({ mail, officers, sends, applicants: [], properties: [], now }).filter((c) => c.state === 'waiting').length : 0);

const whoOf = (r: CouncilMailRow) => r.name ?? nameFromAddress(r.address) ?? r.address;

function nextStep(x: { state: CouncilState; inbound: CouncilMailRow[]; outbound: CouncilMailRow[]; bounced: string[]; homes: number; sendable: number; unlisted: Unlisted[]; lastMailer: string | null; now: number }): NextStep | null {
  const daysSince = (iso: string | null) => (iso ? (x.now - Date.parse(iso)) / DAY : Infinity);
  if (x.state === 'waiting') return { kind: 'reply', words: `Answer ${whoOf(x.inbound[0])}: ${x.inbound[0].subject ?? 'no subject'}` };
  if (x.homes && !x.sendable) {
    const box = x.unlisted.find((u) => u.mailbox);
    return { kind: 'add_contact', words: box ? `${plural(x.homes, 'home')} here: add ${box.address} to the list so it can be sent them` : `${plural(x.homes, 'home')} here and nobody you may email: add their lettings mailbox` };
  }
  if (x.homes && daysSince(x.lastMailer) > 14) return { kind: 'send_list', words: `Send them the list: ${plural(x.homes, 'home')} here${x.lastMailer ? `, last sent ${agoWords(x.lastMailer, x.now)}` : ''}` };
  if (x.bounced.length) return { kind: 'bounced', words: `${x.bounced[0]} could not be delivered: find another address` };
  if (x.state === 'no_reply' && daysSince(x.outbound[0]?.at ?? null) >= 7) return { kind: 'follow_up', words: 'Follow up: a week or more without an answer' };
  if (x.state === 'quiet') return { kind: 'check_in', words: x.sendable ? 'Check in: nothing for 30 days' : 'Gone quiet: check who to write to' };
  return null;
}

/** A council with homes to send and nobody to send them to (COU-1): no contact at all, or contacts but none who may be
 *  emailed (nobody opted in, sent a client or gave a team mailbox). `box` is a mailbox there Keel has written to before. */
export interface ContactGap { council: CouncilActivity; why: 'none' | 'not_allowed'; box: Unlisted | null }
export const contactGaps = (councils: CouncilActivity[]): ContactGap[] => councils
  .filter((c) => c.homes.length > 0 && c.sendable.length === 0)
  .map((c): ContactGap => ({ council: c, why: c.officers.length ? 'not_allowed' : 'none', box: c.unlisted.find((u) => u.mailbox) ?? null }))
  .sort((a, b) => b.council.homes.length - a.council.homes.length || a.council.council.name.localeCompare(b.council.council.name));

/** Whether a council belongs on the map by default: every London one, and any other Keel has dealings or homes with. */
export const onMapByDefault = (a: CouncilActivity) => a.council.county === null || a.state !== 'none' || a.homes.length > 0 || a.officers.length > 0;

/** Emails with council addresses Keel cannot place on the map (Capital Letters, a council far away), most recent first. */
export function elsewhere(mail: CouncilMailRow[], officers: OfficerRecord[]): Array<{ domain: string; sent: number; received: number; last: string }> {
  const byAddress = new Map(officers.flatMap((o) => (o.email ? [[clean(o.email), o] as const] : [])));
  const out = new Map<string, { domain: string; sent: number; received: number; last: string }>();
  for (const m of mail) {
    const o = byAddress.get(m.address);
    if (m.kind === 'bounce' || councilOfEmail(m.address) || (o && councilOfOfficer(o))) continue;
    const d = domainOf(m.address);
    const e = out.get(d) ?? { domain: d, sent: 0, received: 0, last: m.at };
    e[m.direction] += 1;
    if (m.at > e.last) e.last = m.at;
    out.set(d, e);
  }
  return [...out.values()].sort((a, b) => b.last.localeCompare(a.last));
}

// ── What each mailer brought back ──────────────────────────────────

export interface MailerResult {
  key: string;
  at: string;
  subject: string;
  addresses: string[];
  councils: string[];
  replied: Array<{ address: string; who: string; council: string | null; at: string; link: string | null }>;
  bounced: string[];
  away: number;
  link: string | null;
}

/** Each property list sent: how many it went to, who wrote back about it, and what could not be delivered. A reply counts
 *  for the last list before it, by its thread or its subject, within 30 days. */
export function mailerResults(mail: CouncilMailRow[]): MailerResult[] {
  const out = new Map<string, MailerResult & { threads: Set<string>; plain: string }>();
  for (const m of mail) {
    if (m.direction !== 'sent' || m.kind !== 'mailer') continue;
    const plain = plainSubject(m.subject);
    const key = `${plain}|${m.at.slice(0, 10)}`;
    const r = out.get(key) ?? { key, at: m.at, subject: m.subject ?? 'No subject', addresses: [], councils: [], replied: [], bounced: [], away: 0, link: m.link, threads: new Set<string>(), plain };
    if (!r.addresses.includes(m.address)) r.addresses.push(m.address);
    const c = councilOfEmail(m.address)?.name;
    if (c && !r.councils.includes(c)) r.councils.push(c);
    if (m.at < r.at) r.at = m.at;
    if (m.thread) r.threads.add(m.thread);
    out.set(key, r);
  }
  const list = [...out.values()].sort((a, b) => b.at.localeCompare(a.at));
  for (const m of mail) {
    if (m.direction !== 'received') continue;
    const subject = plainSubject(m.subject);
    const r = list.find((x) => x.at <= m.at && Date.parse(m.at) - Date.parse(x.at) < 30 * DAY && (
      (!!m.thread && x.threads.has(m.thread)) || (subject.length > 8 && subject === x.plain)
      || (m.kind !== 'email' && subject.includes(x.plain) && x.plain.length > 8) || (m.kind === 'bounce' && x.addresses.includes(m.address) && Date.parse(m.at) - Date.parse(x.at) < DAY)));
    if (!r) continue;
    if (m.kind === 'bounce') { if (!r.bounced.includes(m.address)) r.bounced.push(m.address); }
    else if (m.kind === 'auto') r.away += 1;
    else if (!r.replied.some((x) => x.address === m.address)) r.replied.push({ address: m.address, who: whoOf(m), council: councilOfEmail(m.address)?.name ?? null, at: m.at, link: m.link });
  }
  return list.map(({ threads: _t, plain: _p, ...r }) => r);
}

/** The officer-list row for a team mailbox found in Outlook: there to be written to, so it needs no opt-in. */
export const mailboxRow = (u: Unlisted): Partial<OfficerRecord> => ({
  name: null, email: u.address, council: u.council, status: 'active', route_type: 'procurement_mailbox', notes: `Added from Outlook (${plural(u.sent, 'email')} sent)`,
});
