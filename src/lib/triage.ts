// Triage: Keel reads every referral and says how hot it is, where it stands and the one thing to do next.
//
//   priority   Hot (act now), Warm (today), Cool (keep warm), Parked (on ice, housed or lost), from a score of 0 to 100:
//              urgency, an officer's referral, what fits in stock, money likely, a reply or outcome owed, a viewing or
//              offer under way; missing answers and going cold take points off. Anything late makes it Hot.
//   stations   the line every referral runs down: received, details, replied (officer referrals), matched, sent,
//              viewing, offer, housed. Each is done, now, late, to do or not needed.
//   next       the one thing to do now, then the rest in order: reply to the officer, record a viewing, tell the officer
//              how it went, confirm a viewing, push an offer, the next step someone set, send the best matches, ask
//              what is missing, chase a quiet client, find stock when nothing fits, check in when cold.
//   reply      a first reply to the referring officer, drafted from what fits (client's first name only).
//
// Pure and server-safe: the client page, Home, the Pipeline and netlify/functions/machine-tick.ts all use it. Nothing
// here writes anything.

import type { Applicant, Deal } from './types';
import { bestForClient, matchesForApplicant, overTheirLha } from './matchRules';
import type { RuleOptions, RuleProperty, RuledPropertyMatch } from './matchRules';
import { prospectFor } from './prospects';
import type { Prospect, ProspectContext } from './prospects';
import { gapWords, holdsUp, matchingGaps, rateOf } from './clientProfile';
import { askedState } from './askInfo';
import type { LastContact } from './contacts';
import { clientNeeds } from './propertyMatch';
import { replyState, outcomeBack, dueWords } from './viewings';
import { coldDays, isLive, shortAddress, viewingShort, viewingWhen, wasSent } from './progress';
import { benefitsOf, councilOf, isActive, stillToHouse, isHoused, isIced, isUrgent, isFresh, receivedAt, referralAgeDays } from './search';
import { fromHousingOfficer } from './money';
import { outreachOf } from './outreach';
import { activeSettings } from './settings';
import { sizeWords } from './lha';
import { money, shortDate } from './format';
import { signature } from './business';

export type Priority = 'hot' | 'warm' | 'cool' | 'parked';
export const PRIORITY_WORDS: Record<Priority, string> = { hot: 'Hot', warm: 'Warm', cool: 'Cool', parked: 'Parked' };
export const PRIORITY_HINT: Record<Priority, string> = {
  hot: 'Act now', warm: 'Work on today', cool: 'Keep warm', parked: 'Nothing to do',
};
const PRIORITY_RANK: Record<Priority, number> = { hot: 0, warm: 1, cool: 2, parked: 3 };

export type StationKey = 'received' | 'details' | 'replied' | 'matched' | 'sent' | 'viewing' | 'offer' | 'housed';
export type StationState = 'done' | 'now' | 'late' | 'todo' | 'skip';
export interface Station { key: StationKey; label: string; state: StationState; at: string | null; note: string | null }
export const STATION_LABEL: Record<StationKey, string> = {
  received: 'Received', details: 'Details', replied: 'Replied', matched: 'Matched', sent: 'Sent', viewing: 'Viewing', offer: 'Offer', housed: 'Housed',
};

export type ActionKind = 'reply' | 'record' | 'outcome' | 'viewing' | 'offer' | 'movein' | 'step' | 'send' | 'ask' | 'chase' | 'source' | 'checkin';
/** the client page card an action is done on */
export type ActionCard = 'profile' | 'notes' | 'progress' | 'suitable' | 'details' | 'nextstep';
export interface TriageAction {
  kind: ActionKind;
  /** "Reply to [officer] about [client]" */
  words: string;
  /** "First reply due by 2pm today" */
  why: string;
  /** ISO time it is due, when it has one */
  due: string | null;
  late: boolean;
  card: ActionCard;
}

export interface TriageMatches {
  strong: number; good: number; possible: number; total: number;
  /** of those, the ones that can be sent: not marked not ready, and their size recorded */
  ready: number;
  /** the best 1 to 3, ready to send (not marked not ready) */
  best: Array<{ id: string | null; address: string; rent: number | null; strength: 'strong' | 'good' | 'possible'; line: string; prospect: Prospect | null }>;
}

export interface Factor { words: string; points: number }

export interface Triage {
  id: string;
  priority: Priority;
  score: number;
  /** "Single, 35 plus, on UC and PIP. Officer referral from Harrow. 3 strong fits within their LHA." */
  verdict: string;
  /** who they are, in a few words: "Single, 35 plus" */
  who: string;
  stations: Station[];
  /** the station they are at: the first not done */
  at: StationKey;
  next: TriageAction | null;
  actions: TriageAction[];
  /** what matching still needs from them */
  gaps: string[];
  matches: TriageMatches;
  /** what the best match could bring Keel, times its chance */
  expected: number | null;
  /** why the score is what it is, biggest first */
  factors: Factor[];
  /** a first reply to the referring officer, drafted; null unless an officer sent them */
  reply: { to: string | null; officer: string; subject: string; body: string } | null;
  late: boolean;
}

export interface TriageInput {
  /** available properties (void or under offer) */
  properties: RuleProperty[];
  /** this client's deals */
  deals: Deal[];
  opts?: RuleOptions;
  ctx?: ProspectContext | null;
  now?: Date;
  /** the person drafting the reply, for the sign-off */
  myName?: string | null;
  /** the last word with each client: someone asked for their answers is waited for, not asked again the same day */
  contacts?: ReadonlyMap<string, LastContact>;
}

const first = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] || 'them';
const officerFirst = (a: Applicant) => {
  const f = first(a.officer_name);
  return f === 'them' ? 'their officer' : f;
};
const AFTER_VIEWING: Deal['status'][] = ['viewed', 'offered', 'accepted', 'moved_in'];
const OFFER_ON: Deal['status'][] = ['offered', 'accepted', 'moved_in'];
const HOUR = 3_600_000;
/** A client asked for their answers is given this long before Keel says to ask again. */
const ASK_AGAIN_DAYS = 2;

/** Who is moving in, in a few words: "Single, 35 plus", "Couple", "Family, 2 children". */
export function whoWords(a: Applicant): string {
  const r = rateOf(a);
  const h = r.household.value;
  const age = r.ageBand.value === '35_plus' ? '35 plus' : r.ageBand.value === 'under_35' ? 'under 35' : null;
  if (h === 'family') {
    const kids = a.children ?? 0;
    return kids > 0 ? `Family, ${kids} ${kids === 1 ? 'child' : 'children'}` : 'Family';
  }
  if (h === 'couple') return 'Couple';
  if (h === 'single') return age ? `Single, ${age}` : 'Single, age not known';
  if (h === 'other') return age ? `Sharing adults, ${age}` : 'Sharing adults';
  return 'Household not known';
}

function benefitWords(a: Applicant): string | null {
  const b = benefitsOf(a).map((x) => (x.key === 'hb' ? 'housing benefit' : x.label));
  if (!b.length) return a.on_uc === false ? 'not on UC' : null;
  return `on ${b.length === 1 ? b[0] : `${b.slice(0, -1).join(', ')} and ${b[b.length - 1]}`}`;
}

function routeWords(a: Applicant): string {
  const council = councilOf(a);
  if (fromHousingOfficer(a)) return council ? `Officer referral from ${council}` : 'Officer referral';
  return council ? `From ${council}` : 'Came to Keel directly';
}

const kept = new WeakMap<Applicant, { key: unknown[]; triage: Triage }>();

/** Triage one client. Kept until the client, the properties, their deals, the options, the context or the hour change. */
export function triageOf(a: Applicant, x: TriageInput): Triage {
  const now = x.now ?? new Date();
  const key = [x.properties, x.deals.length, ...x.deals, x.opts, x.ctx, Math.floor(now.getTime() / (5 * 60_000)), activeSettings(), x.myName, x.contacts?.get(a.id)];
  const hit = kept.get(a);
  if (hit && hit.key.length === key.length && hit.key.every((k, i) => k === key[i])) return hit.triage;
  const triage = triageNow(a, x, now);
  kept.set(a, { key, triage });
  return triage;
}

function triageNow(a: Applicant, x: TriageInput, now: Date): Triage {
  const s = activeSettings();
  const name = first(a.full_name);
  const every = x.deals.filter((d) => d.applicant_id === a.id);
  // a home added for them but not sent has not reached them: it is something to do, not something done
  const toSend = every.filter((d) => !wasSent(d));
  const deals = every.filter(wasSent);
  const active = stillToHouse(a);
  const iced = isIced(a, now);
  const housed = isHoused(a) || deals.some((d) => d.status === 'moved_in');
  const officer = fromHousingOfficer(a);
  const gaps = matchingGaps(a);
  const needs = clientNeeds(a);
  const factors: Factor[] = [];
  const add = (words: string, points: number) => { if (points) factors.push({ words, points }); };

  // what fits now (only for clients still being housed: matching the rest is wasted work)
  // over their LHA (shown only with the switch) is not something that fits
  const ruled: RuledPropertyMatch<RuleProperty>[] = active && !iced ? matchesForApplicant(a, x.properties, x.opts ?? {}).filter((m) => !overTheirLha(m.match)) : [];
  const ready = ruled.filter((m) => !m.property.not_ready_at);
  const count = (k: 'strong' | 'good' | 'possible') => ruled.filter((m) => m.match.strength === k).length;
  const bestRows = bestForClient(a, ready);
  const best = bestRows.map((m) => ({
    id: m.property.id ?? null, address: m.property.address_line, rent: m.property.rent_pcm ?? null, strength: m.match.strength, line: m.match.line,
    prospect: x.ctx ? prospectFor(m.match, m.property, x.ctx) : null,
  }));
  const matches: TriageMatches = { strong: count('strong'), good: count('good'), possible: count('possible'), total: ruled.length, ready: ready.filter((x) => !x.match.cautions.includes('Size not stated')).length, best };
  const expected = best.reduce<number | null>((top, b) => (b.prospect?.expected != null && (top === null || b.prospect.expected > top) ? b.prospect.expected : top), null);

  // ── stations ──
  const reply = replyState(a, now);
  const sentAt = a.last_outreach_at ?? deals.map((d) => d.created_at).sort()[0] ?? null;
  const viewings = deals.filter((d) => d.viewing_at).sort((p, q) => (p.viewing_at ?? '').localeCompare(q.viewing_at ?? ''));
  const upcoming = viewings.find((d) => d.status === 'viewing' && new Date(d.viewing_at!) > now) ?? null;
  const unrecorded = viewings.filter((d) => d.status === 'viewing' && new Date(d.viewing_at!) <= now
    && now.getTime() - new Date(d.viewing_at!).getTime() <= s.responses.watchDays * 86_400_000);
  const viewed = deals.some((d) => AFTER_VIEWING.includes(d.status) || (d.status === 'fell_through' && !!d.viewing_outcome && d.viewing_outcome !== 'no_show'));
  const offer = deals.find((d) => d.status === 'offered' || d.status === 'accepted') ?? null;
  const stations: Station[] = [
    { key: 'received', label: STATION_LABEL.received, state: 'done', at: receivedAt(a), note: null },
    { key: 'details', label: STATION_LABEL.details, state: gaps.length ? 'now' : 'done', at: null, note: gaps.length ? `Missing: ${gaps.join(', ')}` : null },
    {
      key: 'replied', label: STATION_LABEL.replied, at: reply?.repliedAt ?? null,
      state: !reply ? 'skip' : reply.repliedAt ? 'done' : reply.overdue ? 'late' : reply.waiting ? 'now' : 'skip',
      note: !reply ? null : reply.repliedAt ? null : reply.waiting ? `First reply ${dueWords(reply.due, now)}` : 'No first reply recorded',
    },
    { key: 'matched', label: STATION_LABEL.matched, state: ruled.length || sentAt || every.length ? 'done' : 'now', at: null,
      note: ruled.length ? `${matches.strong} strong, ${matches.good} good, ${matches.possible} possible` : every.length ? null : 'Nothing in stock fits yet' },
    { key: 'sent', label: STATION_LABEL.sent, state: sentAt || deals.length ? 'done' : ready.length || toSend.length ? 'now' : 'todo', at: sentAt, note: null },
    {
      key: 'viewing', label: STATION_LABEL.viewing, at: upcoming?.viewing_at ?? viewings[viewings.length - 1]?.viewing_at ?? null,
      state: viewed ? 'done' : unrecorded.length ? 'late' : upcoming ? 'now' : 'todo',
      note: unrecorded.length ? 'Viewing to record' : upcoming ? viewingShort(upcoming.viewing_at!) : null,
    },
    { key: 'offer', label: STATION_LABEL.offer, state: deals.some((d) => OFFER_ON.includes(d.status)) ? (offer && !housed ? 'now' : 'done') : 'todo', at: null,
      note: offer ? (offer.status === 'accepted' ? 'Accepted: moving in' : 'Offer made') : null },
    { key: 'housed', label: STATION_LABEL.housed, state: housed ? 'done' : 'todo', at: null, note: null },
  ];
  if (housed) for (const st of stations) if (st.state !== 'skip') st.state = 'done';
  const at = (stations.find((st) => st.state !== 'done' && st.state !== 'skip') ?? stations[stations.length - 1]).key;

  // ── actions ──
  const actions: TriageAction[] = [];
  if (active && !iced) {
    if (reply?.waiting) {
      actions.push({ kind: 'reply', card: 'progress', due: reply.due.toISOString(), late: reply.overdue,
        words: `Reply to ${officerFirst(a)} about ${name}`,
        why: reply.overdue ? `First reply was due ${dueWords(reply.due, now).replace(/^by /, '')}` : `First reply ${dueWords(reply.due, now)}` });
    }
    for (const d of unrecorded) {
      actions.push({ kind: 'record', card: 'progress', due: d.viewing_at, late: now.getTime() - new Date(d.viewing_at!).getTime() > 2 * HOUR,
        words: `Record how ${name}'s viewing went`, why: `${shortAddress(d.address)}, ${viewingWhen(d.viewing_at!)}` });
    }
    for (const d of deals) {
      const back = outcomeBack(d, a, now);
      if (back?.waiting) {
        actions.push({ kind: 'outcome', card: 'progress', due: back.due.toISOString(), late: back.overdue,
          words: `Tell ${officerFirst(a)} how ${name}'s viewing went`, why: `Due back ${dueWords(back.due, now)}: ${shortAddress(d.address)}` });
      }
    }
    if (upcoming && new Date(upcoming.viewing_at!).getTime() - now.getTime() < 48 * HOUR) {
      actions.push({ kind: 'viewing', card: 'progress', due: upcoming.viewing_at, late: false,
        words: `Confirm ${name}'s viewing`, why: `${viewingShort(upcoming.viewing_at!)} at ${shortAddress(upcoming.address)}` });
    }
    if (offer) {
      actions.push(offer.status === 'accepted'
        ? { kind: 'movein', card: 'progress', due: null, late: false, words: `Get ${name} moved in`, why: `Offer accepted at ${shortAddress(offer.address)}: work through the move-in checklist` }
        : { kind: 'offer', card: 'progress', due: null, late: false, words: `Get an answer on ${name}'s offer`, why: `Offer made at ${shortAddress(offer.address)}` });
    }
    if (a.next_step?.trim() && a.next_call_at && a.next_call_at <= isoDayOf(now)) {
      actions.push({ kind: 'step', card: 'nextstep', due: `${a.next_call_at}T09:00:00`, late: a.next_call_at < isoDayOf(now),
        words: a.next_step.trim(), why: a.next_call_at < isoDayOf(now) ? `Next step, was due ${shortDate(a.next_call_at)}` : 'Next step, due today' });
    }
    const liveDeal = deals.some(isLive);
    for (const d of toSend) {
      actions.push({ kind: 'send', card: 'progress', due: null, late: false, words: `Send ${name} ${shortAddress(d.address)}`, why: 'Added to their Progress, not sent yet' });
    }
    if (!liveDeal && !toSend.length && best.length && !sentAt) {
      actions.push({ kind: 'send', card: 'suitable', due: null, late: false,
        words: `Send ${name} ${best.length === 1 ? 'their best match' : `their best ${best.length}`}`,
        why: best.map((b) => shortAddress(b.address)).join(', ') });
    }
    if (gaps.length) {
      const asked = askedState(a, x.contacts?.get(a.id));
      const days = asked ? daysSince(asked.at, now) : null;
      actions.push(days !== null && days < ASK_AGAIN_DAYS
        ? { kind: 'ask', card: 'details', due: null, late: false, words: `Wait for ${name}'s answers`, why: `Asked ${days < 1 ? 'in the last day' : 'yesterday'}: ${gapWords(gaps)}` }
        : { kind: 'ask', card: 'details', due: null, late: false, words: `Ask ${name}${days === null ? '' : ' again'}: ${gapWords(gaps)}`,
          why: days === null ? (holdsUp(gaps).length ? 'Matching needs these answers' : 'To check before a viewing') : `Asked ${Math.floor(days)} days ago, no answer yet` });
    }
    const out = outreachOf(a, s.outreach.noReplyDays, now);
    if (!liveDeal && out?.status === 'no_reply') {
      actions.push({ kind: 'chase', card: 'notes', due: null, late: false, words: `Chase ${name}`, why: out.words });
    } else if (!liveDeal && sentAt && best.length && out?.status !== 'replied' && a.last_outreach_at && daysSince(a.last_outreach_at, now) >= 7) {
      actions.push({ kind: 'send', card: 'suitable', due: null, late: false, words: `Send ${name} what fits now`, why: `Last sent ${shortDate(a.last_outreach_at)}` });
    }
    if (!ruled.length && !liveDeal && !toSend.length) {
      const size = rateOf(a).size.value;
      const where = needs.askNames[0] ?? councilOf(a);
      actions.push({ kind: 'source', card: 'suitable', due: null, late: false,
        words: `Find ${name} a ${size ? sizeWords(size) : 'home'}${where ? ` in ${where}` : ''}`, why: 'Nothing in stock fits them: ask providers' });
    }
    const cold = coldDays(a, every, now);
    if (cold !== null) {
      actions.push({ kind: 'checkin', card: 'notes', due: null, late: false, words: `Check in with ${name}, or move them to Lost`, why: `Nothing for ${cold} days` });
    }
  }
  const ORDER: ActionKind[] = ['reply', 'outcome', 'record', 'viewing', 'movein', 'offer', 'step', 'send', 'ask', 'chase', 'source', 'checkin'];
  actions.sort((p, q) => Number(q.late) - Number(p.late) || ORDER.indexOf(p.kind) - ORDER.indexOf(q.kind));

  // ── score ──
  let score = 30;
  if (!active || iced || housed) {
    score = 0;
  } else {
    if (a.urgency === 'homeless_tonight') add('Homeless tonight', 24);
    else if (isUrgent(a)) add('Urgent', 16);
    if (needs.outOfArea === 'temporary accommodation' && a.urgency !== 'homeless_tonight') add('In temporary accommodation', 6);
    if (officer) add('Officer referral: an incentive often comes with it', 14);
    if (isFresh(a, now)) add('New this week', 8);
    if (reply?.waiting) add(reply.overdue ? 'First reply to the officer is late' : 'First reply to the officer is owed', reply.overdue ? 26 : 16);
    if (unrecorded.length) add('A viewing to record', 18);
    if (actions.some((x) => x.kind === 'outcome')) add('The officer is owed a viewing outcome', 16);
    if (upcoming) add('Viewing booked', 12);
    if (offer) add(offer.status === 'accepted' ? 'Offer accepted' : 'Offer made', offer.status === 'accepted' ? 26 : 20);
    if (matches.strong) add(`${matches.strong} strong ${matches.strong === 1 ? 'fit' : 'fits'} in stock`, Math.min(20, 12 + 3 * matches.strong));
    else if (matches.good) add(`${matches.good} good ${matches.good === 1 ? 'fit' : 'fits'} in stock`, 9);
    else if (matches.possible) add('Only possible fits in stock', 3);
    else if (!deals.some(isLive)) add('Nothing in stock fits', -8);
    if (expected !== null && expected >= 500) add(`About ${money(Math.round(expected / 50) * 50)} likely`, Math.min(12, Math.round(expected / 400)));
    if (gaps.length) add(`Missing ${gaps.length} ${gaps.length === 1 ? 'answer' : 'answers'} for matching`, -Math.min(12, 3 * gaps.length));
    const cold = coldDays(a, deals, now);
    if (cold !== null) add(`Nothing for ${cold} days`, -14);
    else if (!officer && referralAgeDays(a, now) > s.staleReferralDays) add('Old referral', -8);
    score = Math.max(1, Math.min(100, score + factors.reduce((t, f) => t + f.points, 0)));
  }
  factors.sort((p, q) => Math.abs(q.points) - Math.abs(p.points));
  const late = actions.some((x) => x.late);
  const priority: Priority = !active || iced || housed ? 'parked' : late || score >= 70 ? 'hot' : score >= 45 ? 'warm' : 'cool';

  // ── verdict ──
  const who = whoWords(a);
  const bens = benefitWords(a);
  const fit = !active ? null : iced ? `On ice${a.iced_until ? ` until ${shortDate(a.iced_until)}` : ''}`
    : matches.strong ? `${matches.strong} strong ${matches.strong === 1 ? 'fit' : 'fits'} in stock`
    : matches.good ? `${matches.good} good ${matches.good === 1 ? 'fit' : 'fits'} in stock`
    : matches.possible ? `${matches.possible} possible ${matches.possible === 1 ? 'fit' : 'fits'}`
    : 'Nothing in stock fits yet';
  const state = housed ? 'Housed' : a.stage === 'lost' ? 'Lost' : null;
  const verdict = [`${who}${bens ? `, ${bens}` : ''}.`, `${routeWords(a)}.`, state ? `${state}.` : fit ? `${fit}.` : null].filter(Boolean).join(' ');

  return {
    id: a.id, priority, score, verdict, who, stations, at, next: actions[0] ?? null, actions, gaps, matches, expected,
    factors: factors.slice(0, 6), reply: officer ? draftReply(a, matches, gaps, x.myName ?? null) : null, late,
  };
}

/** A first reply to the officer who sent them: thanks, what fits, what is missing, what happens next. First names only. */
export function draftReply(a: Applicant, m: Pick<TriageMatches, 'best' | 'strong' | 'good'>, gaps: string[], myName: string | null): { to: string | null; officer: string; subject: string; body: string } {
  const name = first(a.full_name);
  const officer = officerFirst(a);
  const areas = [...new Set(m.best.map((b) => shortArea(b.address)).filter(Boolean))].slice(0, 3);
  const fitting = m.strong + m.good;
  const size = rateOf(a).size.value;
  const lines = [
    `Hi ${officer === 'their officer' ? 'there' : officer},`,
    '',
    `Thank you for referring ${name}. We have their details and are working on it now.`,
    '',
    fitting
      ? `We have ${fitting} ${fitting === 1 ? 'home' : 'homes'} that ${fitting === 1 ? 'fits' : 'fit'} ${name} within their LHA${areas.length ? ` (${areas.join(', ')})` : ''}, and will send ${fitting === 1 ? 'it' : 'them'} to ${name} today.`
      : `Nothing in our current stock fits ${name} yet. We are asking our landlords for ${size ? `a ${sizeWords(size)}` : 'a home'} within their LHA.`,
    ...(gaps.length ? ['', `To match ${name} properly, could you confirm: ${gapWords(gaps)}?`] : []),
    '',
    `We will update you after any viewing.`,
    '',
    'Kind regards,',
    ...signature(myName),
  ];
  return { to: a.officer_email?.trim() || null, officer, subject: `Your referral: ${name}`, body: lines.join('\n') };
}

/** The postcode district of an address ("NW10"), else nothing. */
function shortArea(address: string): string | null {
  const m = /\b([A-Z]{1,2}\d[A-Z\d]?)\s*\d[A-Z]{2}\b/i.exec(address) ?? /\b([A-Z]{1,2}\d[A-Z\d]?)\b(?!.*\b[A-Z]{1,2}\d)/i.exec(address);
  return m ? m[1].toUpperCase() : null;
}

const isoDayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysSince = (iso: string, now: Date) => Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000);

// ── Many clients: the machine ─────────────────────────────────────

export interface Machine {
  /** clients at each station (still being housed, not on ice) */
  stations: Array<{ key: StationKey; label: string; count: number; late: number }>;
  byPriority: Record<Priority, number>;
  /** the next things to do across everyone: late first, then hottest */
  queue: Array<{ applicant: Applicant; triage: Triage }>;
  late: number;
}

/** Triage everyone still being housed, and add it up: where they all are on the line, and what to do next. */
export function machineOf(applicants: Applicant[], x: Omit<TriageInput, 'deals'> & { deals: Deal[] }): Machine {
  const byClient = new Map<string, Deal[]>();
  for (const d of x.deals) byClient.set(d.applicant_id, [...(byClient.get(d.applicant_id) ?? []), d]);
  const keys: StationKey[] = ['received', 'details', 'replied', 'matched', 'sent', 'viewing', 'offer', 'housed'];
  const stations = keys.map((key) => ({ key, label: STATION_LABEL[key], count: 0, late: 0 }));
  const byPriority: Record<Priority, number> = { hot: 0, warm: 0, cool: 0, parked: 0 };
  const list: Array<{ applicant: Applicant; triage: Triage }> = [];
  for (const a of applicants) {
    if (!isActive(a, x.now)) continue;
    const t = triageOf(a, { ...x, deals: byClient.get(a.id) ?? [] });
    byPriority[t.priority] += 1;
    const st = stations.find((s) => s.key === t.at)!;
    st.count += 1;
    if (t.stations.find((s) => s.key === t.at)?.state === 'late') st.late += 1;
    list.push({ applicant: a, triage: t });
  }
  list.sort((p, q) => byUrgency(p.triage, q.triage));
  return { stations, byPriority, queue: list.filter((r) => r.triage.next), late: list.filter((r) => r.triage.late).length };
}

/** One number for sorting a list hottest first: late, then priority, then score. Null when parked. */
export function heatOf(t: Pick<Triage, 'priority' | 'score' | 'late'>): number | null {
  if (t.priority === 'parked') return null;
  return (t.late ? 1000 : 0) + (3 - PRIORITY_RANK[t.priority]) * 200 + t.score;
}

/** Late first, then hotter, then higher score, then sooner due. */
export function byUrgency(p: Triage, q: Triage): number {
  return Number(q.late) - Number(p.late) || PRIORITY_RANK[p.priority] - PRIORITY_RANK[q.priority] || q.score - p.score
    || (p.next?.due ?? '9').localeCompare(q.next?.due ?? '9');
}
