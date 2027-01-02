// The Buckets Pipeline (31 December 2026, his brief): everyone still being housed is in exactly one bucket, and the buckets
// add up to Active plus On ice (`clientCounts`). First match wins, in this order:
//
//   ice      On ice: paused (search.ts `isIced`)
//   today    Do today: anything late, a reply owed to their officer, or a next step due today or before
//   play     Close to a home (names.ts): a viewing or offer, or a home they are going for that is still moving
//   cooled   Cooled off: no contact either way for `quietDays` (Team settings, 30), and no next step booked
//   missing  Missing info: nobody knows who is moving in (clientProfile.ts `holdsUp`). The other answers can be not known
//   ready    Ready to match: everyone else, with what is still to check said on their card
//
// Quiet is counted from the latest of Keel's last contact, their last message and the last outreach; with none of them, from
// when they were received. It is not `coldDays`, which goes by when a stage or a deal last moved. A warm-up try (warmUp.ts)
// does not start the count again: otherwise they would leave Cooled off the moment it was sent, not when they answered.
//
// The bucket never needs matching, so 600 clients are quick to sort; what to do next comes from triage (triage.ts), and
// scripts/test-buckets.ts checks the two agree on who is late. Pure, and nothing here says what is in anyone's notes, their
// health, or the words of a next step someone typed.

import type { Applicant, Deal } from './types';
import type { ActionKind } from './triage';
import { bucketOf, clientCounts } from './counts';
import { gapsOf } from './prospects';
import { isLive, isGoing, wasSent } from './progress';
import { effectiveTier, receivedAt } from './search';
import { tierNumbers } from './tiering';
import { activeSettings } from './settings';
import { outcomeBack, replyState, toRecord } from './viewings';
import { gapWords, holdsUp } from './clientProfile';
import { isoDay } from './days';
import { shortDate, shortDay } from './format';
import { CLOSE_TO_A_HOME } from './names';

export type BucketKey = 'ice' | 'today' | 'play' | 'cooled' | 'missing' | 'ready';
/** In the order they are tried: the first that fits is theirs. */
export const BUCKET_ORDER: readonly BucketKey[] = ['ice', 'today', 'play', 'cooled', 'missing', 'ready'];
/** In the order they are shown: what needs someone first. */
export const BUCKETS: ReadonlyArray<{ key: BucketKey; label: string; button: string }> = [
  { key: 'today', label: 'Do today', button: 'Do it' },
  { key: 'play', label: CLOSE_TO_A_HOME, button: 'Next step' },
  { key: 'cooled', label: 'Cooled off', button: 'Warm up' },
  { key: 'missing', label: 'Missing info', button: 'Ask them' },
  { key: 'ready', label: 'Ready to match', button: 'See homes' },
  { key: 'ice', label: 'On ice', button: 'Bring back' },
];
export const BUCKET_LABEL = Object.fromEntries(BUCKETS.map((b) => [b.key, b.label])) as Record<BucketKey, string>;
export const isBucket = (k: string | null | undefined): k is BucketKey => BUCKET_ORDER.includes(k as BucketKey);

/** The one plain line on each tile. */
export function bucketHint(key: BucketKey, quietDays = activeSettings().quietDays): string {
  switch (key) {
    case 'today': return 'Late, owed a reply, or due today';
    case 'play': return 'A viewing, an offer or a home they want';
    case 'cooled': return `Quiet for ${quietDays} days or more`;
    case 'missing': return 'We need to know who is moving in';
    case 'ready': return 'Ready for homes, some with a check first';
    default: return 'Paused until they are ready';
  }
}

// ── Quiet ───────────────────────────────────────────────────────────

const DAY = 86_400_000;
/** The newest of some times that have happened; ones that cannot be read, or are still to come, do not count. */
function newest(times: Array<string | null | undefined>, now: Date): string | null {
  let best: string | null = null;
  for (const t of times) {
    const at = t ? Date.parse(t) : NaN;
    if (Number.isFinite(at) && at <= now.getTime() + 60_000 && (best === null || at > Date.parse(best))) best = t!;
  }
  return best;
}

/** When a warm-up was sent (warmUp.ts `triesOf`). */
export interface TriedAt { at: string }
/** A time that is a warm-up try's own: sending one stamps their last contact in the same moment. */
const isTry = (t: string | null | undefined, tries: readonly TriedAt[]) => !!t && tries.some((x) => Math.abs(Date.parse(x.at) - Date.parse(t)) < 5 * 60_000);

export interface Quiet {
  days: number;
  since: string;
  /** something from us is logged: "Quiet for 34 days"; if not, "No reply from us logged, 34 days". Never one for the other */
  heard: boolean;
  words: string;
}

const dayWords = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
export const quietWords = (days: number, heard: boolean) => (heard
  ? (days < 1 ? 'In touch today' : `Quiet for ${dayWords(days)}`)
  : `No reply from us logged, ${days < 1 ? 'today' : dayWords(days)}`);

/** How long it has been quiet. `contactAt`: Keel's newest contact with them, warm-up tries left out; `tries`: when those
 *  were, so that they count as hearing from us but not as a conversation. */
export function quietOf(a: Applicant, contactAt: string | null, now = new Date(), tries: readonly TriedAt[] = []): Quiet {
  const ours = [contactAt, a.last_contact_at, a.last_outreach_at];
  const since = newest([...ours.filter((t) => !isTry(t, tries)), a.last_inbound_at], now) ?? receivedAt(a);
  const days = Math.max(0, Math.floor((now.getTime() - Date.parse(since)) / DAY)) || 0;
  const heard = tries.length > 0 || ours.some(Boolean);
  return { days, since, heard, words: quietWords(days, heard) };
}

// ── What is owed today ──────────────────────────────────────────────

export interface Owed { kind: 'reply' | 'record' | 'outcome' | 'step'; late: boolean; words: string }

/** A day near enough to say without its year: "Mon 28 Dec". An older one keeps it: "28 Dec 2025". */
const dayOf = (iso: string, now: Date) => (Math.abs(now.getTime() - Date.parse(iso)) < 180 * DAY ? shortDay(iso.length === 10 ? `${iso}T12:00:00` : iso) : shortDate(iso));

/** What someone is waiting for today: the officer's first reply, a viewing to record, its outcome to send back, or a next
 *  step due. The late ones first. The same rules triage uses for what is late. */
export function owedToday(a: Applicant, deals: Deal[], now = new Date()): Owed[] {
  const out: Owed[] = [];
  const reply = replyState(a, now);
  if (reply?.waiting) out.push({ kind: 'reply', late: reply.overdue, words: reply.overdue ? 'Their officer is still waiting for a first reply' : 'Their officer is owed a first reply' });
  const sent = deals.filter(wasSent);
  for (const d of toRecord(sent, now)) out.push({ kind: 'record', late: now.getTime() - Date.parse(d.viewing_at!) > 2 * 3_600_000, words: `Viewing on ${dayOf(d.viewing_at!, now)} to record` });
  for (const d of sent) {
    const back = outcomeBack(d, a, now);
    if (back?.waiting) out.push({ kind: 'outcome', late: back.overdue, words: 'Their officer is owed how the viewing went' });
  }
  const today = isoDay(now);
  if (a.next_call_at && a.next_call_at <= today) {
    const late = a.next_call_at < today;
    out.push({ kind: 'step', late, words: late ? `Next step was due ${dayOf(a.next_call_at, now)}` : 'Next step due today' });
  }
  return out.sort((x, y) => Number(y.late) - Number(x.late));
}

// ── The buckets ─────────────────────────────────────────────────────

export interface Placed {
  applicant: Applicant;
  bucket: BucketKey;
  quiet: Quiet;
  /** one line saying why they are here, safe to show anywhere: no notes, no health, no address */
  why: string;
  /** something of theirs is past its time */
  late: boolean;
  /** in Do today: what is owed first */
  owes: Owed['kind'] | 'message' | null;
  /** already going for a home: in Close to a home, or in Do today and going back there once that is done */
  going: boolean;
}

export interface BucketInput {
  /** everyone's deals */
  deals: Deal[];
  /** Keel's newest contact with a client, warm-up tries left out (warmUp.ts `realContacts`) */
  contactAt?: (id: string) => string | null;
  /** each client's warm-up tries */
  tries?: ReadonlyMap<string, readonly TriedAt[]>;
  /** clients who messaged Keel and are owed an answer, when those count as Do today */
  waiting?: ReadonlySet<string>;
  now?: Date;
  quietDays?: number;
}

const AT_VIEWING = new Set<Deal['status']>(['viewing', 'viewed', 'offered', 'accepted']);

/** Why they are in play, or null: a viewing or offer, or a home they are going for that has moved within `quietDays`. One
 *  only sent to them counts until they go quiet. A stage left at Viewing with every home fallen through and nothing since
 *  is not in play. */
function inPlay(a: Applicant, mine: Deal[], quiet: Quiet, now: Date, quietDays: number): string | null {
  const live = mine.filter((d) => isLive(d) && wasSent(d));
  const offer = live.find((d) => d.status === 'accepted') ?? live.find((d) => d.status === 'offered');
  if (offer) return offer.status === 'accepted' ? 'Offer accepted, moving in' : 'Offer made, waiting for an answer';
  const viewing = live.find((d) => d.status === 'viewing') ?? live.find((d) => AT_VIEWING.has(d.status));
  if (viewing?.status === 'viewed') return 'Viewed a home, waiting for an answer';
  if (viewing) return !viewing.viewing_at ? 'Viewing being booked' : Date.parse(viewing.viewing_at) > now.getTime() ? `Viewing booked for ${shortDay(viewing.viewing_at)}` : `Viewing on ${dayOf(viewing.viewing_at, now)}, not recorded`;
  const recent = (d: Deal) => now.getTime() - Date.parse(d.updated_at) < quietDays * DAY;
  if (live.some((d) => isGoing(d) && recent(d))) return 'Interested in a home';
  if (live.some(recent) && quiet.days < quietDays) return 'Sent a home, waiting to hear';
  if (a.stage !== 'viewing' && a.stage !== 'offer') return null;
  if (mine.length && !live.length && quiet.days >= quietDays) return null;
  return a.stage === 'offer' ? 'At an offer' : 'At a viewing';
}

/** The one bucket a client is in, and why. Null for someone housed or lost. */
export function placeOf(a: Applicant, mine: Deal[], x: Omit<BucketInput, 'deals'> = {}): Placed | null {
  const now = x.now ?? new Date();
  const group = bucketOf(a, now);
  if (group === 'housed' || group === 'lost') return null;
  const quietDays = Math.max(1, x.quietDays ?? activeSettings().quietDays);
  const quiet = quietOf(a, x.contactAt?.(a.id) ?? null, now, x.tries?.get(a.id));
  const play = inPlay(a, mine, quiet, now, quietDays);
  const put = (bucket: BucketKey, why: string, late = false, owes: Placed['owes'] = null): Placed => ({ applicant: a, bucket, quiet, why, late, owes, going: !!play });
  if (group === 'iced') return put('ice', a.iced_until ? `On ice until ${shortDate(a.iced_until)}` : 'On ice, no return date');
  const owed = owedToday(a, mine, now);
  if (owed.length) return put('today', owed[0].words, owed[0].late, owed[0].kind);
  if (x.waiting?.has(a.id)) return put('today', 'Messaged us, no reply logged', true, 'message');
  if (play) return put('play', play);
  // a next step booked for a day still to come: someone has a plan, so they have not cooled off
  if (quiet.days >= quietDays && !a.next_call_at) return put('cooled', quiet.words);
  const gaps = gapsOf(a);
  if (holdsUp(gaps).length) return put('missing', `Missing: ${gapWords(gaps)}`);
  if (a.next_call_at) return put('ready', `Next step booked for ${dayOf(a.next_call_at, now)}`);
  return put('ready', gaps.length ? `Check before a viewing: ${gapWords(gaps)}` : 'We have everything we need');
}

export interface Buckets { by: Record<BucketKey, Placed[]>; of: Map<string, Placed>; total: number }

/** Everyone still being housed, each in one bucket. */
export function bucketsOf(applicants: Applicant[], x: BucketInput): Buckets {
  const now = x.now ?? new Date();
  const deals = new Map<string, Deal[]>();
  for (const d of x.deals) { const l = deals.get(d.applicant_id); if (l) l.push(d); else deals.set(d.applicant_id, [d]); }
  const out: Buckets = { by: { ice: [], today: [], play: [], cooled: [], missing: [], ready: [] }, of: new Map(), total: 0 };
  for (const a of applicants) {
    const p = placeOf(a, deals.get(a.id) ?? NO_DEALS, { ...x, now });
    if (!p) continue;
    out.by[p.bucket].push(p);
    out.of.set(a.id, p);
    out.total += 1;
  }
  return out;
}
const NO_DEALS: Deal[] = [];

/** Whether the buckets add up to Active plus On ice, the figures at the top of every page. */
export const addsUp = (b: Buckets, applicants: Applicant[], now = new Date()): boolean => {
  const c = clientCounts(applicants, now);
  return b.total === c.active + c.iced && b.by.ice.length === c.iced && BUCKET_ORDER.reduce((n, k) => n + b.by[k].length, 0) === b.total;
};

// ── The list inside one ─────────────────────────────────────────────

export type BucketSort = 'best' | 'quiet';

/** Best bets first (triage's own order, hottest first), or the longest quiet first. */
export function sortPlaced(list: Placed[], by: BucketSort, heat: (a: Applicant) => number | null = () => null): Placed[] {
  const name = (p: Placed, q: Placed) => p.applicant.full_name.localeCompare(q.applicant.full_name) || p.applicant.id.localeCompare(q.applicant.id);
  if (by === 'quiet') return [...list].sort((p, q) => q.quiet.days - p.quiet.days || name(p, q));
  const h = new Map(list.map((p) => [p, heat(p.applicant)]));
  return [...list].sort((p, q) => Number(q.late) - Number(p.late) || (h.get(q) ?? -1) - (h.get(p) ?? -1) || name(p, q));
}

export const lateIn = (list: ReadonlyArray<Pick<Placed, 'late'>>): number => list.filter((p) => p.late).length;

/** What to start with, in words: what is late, else what is due, else the next bucket that wants someone. */
export function startWith(held: ReadonlyMap<BucketKey, Placed[]>): { bucket: BucketKey; words: string } | null {
  const n = (b: BucketKey) => held.get(b)?.length ?? 0;
  const late = lateIn(held.get('today') ?? []);
  if (late) return { bucket: 'today', words: late === 1 ? 'Start with the one that is late' : `Start with the ${late} late` };
  if (n('today')) return { bucket: 'today', words: n('today') === 1 ? 'Do the one for today' : `Do today's ${n('today')}` };
  if (n('ready')) return { bucket: 'ready', words: n('ready') === 1 ? 'Match the one who is ready' : `Match the ${n('ready')} who are ready` };
  if (n('missing')) return { bucket: 'missing', words: n('missing') === 1 ? 'Ask one for missing info' : `Ask ${n('missing')} for missing info` };
  if (n('cooled')) return { bucket: 'cooled', words: n('cooled') === 1 ? 'Warm up one client' : `Warm up ${n('cooled')} clients` };
  return null;
}

/** How many of each tier, for the figures and a tub's own words: tier 1 first, tiers with nobody left out. */
export function tierSplit(list: Placed[]): Array<{ tier: number; n: number }> {
  const n = new Map<number, number>();
  for (const p of list) { const t = effectiveTier(p.applicant); n.set(t, (n.get(t) ?? 0) + 1); }
  return tierNumbers().filter((t) => n.has(t)).map((t) => ({ tier: t, n: n.get(t)! }));
}

/** What the main button on a card says. For Do today it is what triage says is next, in words that give nothing away. */
const TODAY: Record<ActionKind, string> = {
  reply: 'Reply to their officer', outcome: 'Tell their officer', record: 'Record the viewing', viewing: 'Confirm the viewing', movein: 'Get them moved in', offer: 'Chase the offer',
  step: 'Do the next step', send: 'Send homes', ask: 'Ask them', chase: 'Chase them', source: 'Find a home', checkin: 'Check in',
};
export const mainButton = (p: Pick<Placed, 'bucket' | 'owes'>, next: ActionKind | null = null): string =>
  p.bucket !== 'today' ? BUCKETS.find((b) => b.key === p.bucket)!.button : !p.owes || p.owes === 'message' ? 'Reply to them' : TODAY[next ?? p.owes];
