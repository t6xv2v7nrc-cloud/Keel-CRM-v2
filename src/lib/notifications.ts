// What needs you, as notifications: the bell in the top bar (and the pop-ups while Keel is open) reads from here, by
// the same rules as Home. Nothing is stored for them: each is worked out from the clients, deals, the Bin, Finances
// and Outlook, with an id that stays the same while it is the same thing, so it can be marked read on this device and
// come back unread only when something new happens (another item in the Bin, a viewing moved).
//
// Words: first names and short addresses only, as these can show on a locked phone (push.ts sends the same).

import type { Activity, Applicant, Deal, Receivable } from './types';
import { binWait, responsesDue, dueWords } from './viewings';
import { clockTime, money } from './format';
import type { PaidByOther } from './moneyIn';
import { shortAddress } from './progress';
import { isOpen, overdueDays, awaitingSignUp } from './money';
import { isActive, isIced } from './search';

export type NoticeKind = 'bin' | 'reply' | 'record' | 'outcome' | 'viewing' | 'steps' | 'overdue' | 'officer_email' | 'email' | 'ice' | 'hot' | 'task' | 'paid';

export interface Notice {
  id: string;
  /** each thing the line stands for: "3 in the Bin to review" is three. The red badges count these (newBadges.ts) */
  of: string[];
  kind: NoticeKind;
  title: string;
  detail: string | null;
  href: string;
  /** when it happened, or when it is due: newest first within the urgent and the rest */
  at: string;
  urgent: boolean;
}

export interface NoticeInput {
  applicants: Applicant[];
  deals: Deal[];
  inbox: Array<{ id: string; status: string; source_hint: string | null; created_at: string }>;
  receivables: Receivable[];
  /** Outlook emails waiting to be filed (0026) */
  officerEmails: Array<{ message_id: string; from_name: string | null; from_address: string; subject: string | null; received_at: string }>;
  /** officers' emails that went on a client's timeline (activities of kind "email") */
  emails: Activity[];
  /** next steps due today or before, by client */
  stepsDue: number;
  /** each client's triage as the server kept it (0045, machine-tick): a client who turned hot is said once */
  triage?: Array<{ applicant_id: string; priority: string; next_kind: string | null; next_words: string | null; changed_at: string }>;
  /** tasks due for whoever is looking (0053) */
  tasksDue?: Array<{ id: string; title: string; due_on: string }>;
  /** what someone else on the team marked paid in the last day (moneyIn.ts), only for people who can see Finances */
  paid?: PaidByOther[];
  now?: Date;
}

const first = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] || 'A client';
/** The officer by first name; in full when they share it with the client ("Reply to Priya Example about Priya"). */
const officerFirst = (a: Applicant) => {
  const f = first(a.officer_name);
  if (f === 'A client') return 'their officer';
  return f === first(a.full_name) ? (a.officer_name ?? '').trim() : f;
};
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** For a line that only holds a number: one thing for each up to it, so one more is one new thing. */
const upTo = (start: string, n: number) => Array.from({ length: n }, (_, i) => `${start}:${i + 1}`);

/** Everything that needs someone now: urgent first, then newest. */
export function noticesFor(x: NoticeInput): Notice[] {
  const now = x.now ?? new Date();
  const today = isoDay(now);
  const out: Notice[] = [];
  /** a line stands for one thing, itself, unless it says otherwise */
  const add = (n: Omit<Notice, 'of'> & { of?: string[] }) => out.push({ of: [n.id], ...n });
  const byId = new Map(x.applicants.map((a) => [a.id, a]));

  // the Bin: one line for all waiting, unread again when another arrives
  const review = x.inbox.filter((i) => i.status === 'review').sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (review.length) {
    const late = review.filter((i) => binWait(i.created_at, now).late).length;
    add({
      id: `bin:${review[0].id}`, of: review.map((i) => `bin:${i.id}`), kind: 'bin', href: '/bin', at: review[0].created_at, urgent: late > 0,
      title: review.length === 1 ? 'New in the Bin to review' : `${review.length} in the Bin to review`,
      detail: [late ? `${late} late` : null, review[0].source_hint ? `Newest: ${review[0].source_hint}` : null].filter(Boolean).join('. ') || null,
    });
  }

  // replies and outcomes owed to officers, viewings to record (Home's Waiting on us)
  for (const d of responsesDue(x.applicants, x.deals, now)) {
    const soon = d.overdue || d.due.getTime() - now.getTime() < 60 * 60_000;
    const when = d.overdue ? `Late: was due ${dueWords(d.due, now)}` : `Due ${dueWords(d.due, now)}`;
    if (d.kind === 'reply') {
      add({ id: `reply:${d.applicant.id}`, kind: 'reply', href: `/applicants/${d.applicant.id}`, at: d.due.toISOString(), urgent: soon,
        title: `Reply to ${officerFirst(d.applicant)} about ${first(d.applicant.full_name)}`, detail: `${when}. A nomination gets a first reply within 4 working hours.` });
    } else if (d.kind === 'outcome') {
      add({ id: `outcome:${d.deal.id}`, kind: 'outcome', href: `/applicants/${d.applicant.id}`, at: d.due.toISOString(), urgent: soon,
        title: `Tell ${officerFirst(d.applicant)} how ${first(d.applicant.full_name)}'s viewing went`, detail: `${when}. ${shortAddress(d.deal.address)}` });
    } else {
      add({ id: `record:${d.deal.id}`, kind: 'record', href: `/applicants/${d.applicant.id}`, at: d.due.toISOString(), urgent: d.overdue,
        title: `How did ${first(d.applicant.full_name)}'s viewing go?`, detail: `${shortAddress(d.deal.address)}: record it, then tell the officer` });
    }
  }

  // viewings in the next 3 hours (urgent within the hour)
  for (const d of x.deals) {
    if (!d.viewing_at || d.status !== 'viewing') continue;
    const at = new Date(d.viewing_at);
    const mins = (at.getTime() - now.getTime()) / 60_000;
    if (mins < -15 || mins > 180) continue;
    const a = byId.get(d.applicant_id);
    add({ id: `viewing:${d.id}:${d.viewing_at}`, kind: 'viewing', href: `/applicants/${d.applicant_id}`, at: d.viewing_at, urgent: mins <= 60,
      title: `Viewing at ${clockTime(at)}: ${first(a?.full_name)}`, detail: shortAddress(d.address) });
  }

  // next steps due: one line, unread again when there are more
  if (x.stepsDue > 0) {
    add({ id: `steps:${today}:${x.stepsDue}`, of: upTo(`steps:${today}`, x.stepsDue), kind: 'steps', href: '/', at: `${today}T08:00:00`, urgent: false,
      title: `${x.stepsDue} ${x.stepsDue === 1 ? 'next step' : 'next steps'} due`, detail: 'On Home, under To do' });
  }

  // tasks due: one line too. Their words stay in Keel, as a title can name a client
  const tasks = x.tasksDue ?? [];
  if (tasks.length) {
    const late = tasks.filter((t) => t.due_on < today).length;
    add({ id: `task:${today}:${tasks.length}`, of: upTo(`task:${today}`, tasks.length), kind: 'task', href: '/', at: `${today}T08:00:00`, urgent: false,
      title: `${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'} due`, detail: late ? `${late} late. On Home, under To do` : 'On Home, under To do' });
  }

  // money owed and overdue
  for (const r of x.receivables) {
    if (!isOpen(r) || awaitingSignUp(r)) continue;
    const late = overdueDays(r, today);
    if (late === null || late <= 0) continue;
    add({ id: `overdue:${r.id}`, kind: 'overdue', href: '/finances', at: r.due_on ?? today, urgent: late >= 14,
      title: `${r.amount != null ? money(r.amount) : 'A payment'} late from ${r.payer}`, detail: `Late by ${late} ${late === 1 ? 'day' : 'days'}` });
  }

  // officers' emails from Outlook: waiting to be filed, and ones that went on a client's timeline (last 3 days)
  const waiting = [...x.officerEmails].sort((a, b) => b.received_at.localeCompare(a.received_at));
  if (waiting.length) {
    add({ id: `officer_email:${waiting[0].message_id}`, of: waiting.map((w) => `officer_email:${w.message_id}`), kind: 'officer_email', href: '/bin', at: waiting[0].received_at, urgent: false,
      title: waiting.length === 1 ? `Email from ${waiting[0].from_name ?? waiting[0].from_address} to file` : `${waiting.length} officer emails to file`,
      detail: waiting[0].subject });
  }
  const since = new Date(now.getTime() - 3 * 86_400_000).toISOString();
  for (const e of x.emails) {
    if (e.kind !== 'email' || e.created_at < since) continue;
    const who = /^Email from ([^:(]+)/.exec(e.body)?.[1]?.trim() ?? 'An officer';
    const a = byId.get(e.entity_id);
    add({ id: `email:${e.id}`, kind: 'email', href: `/applicants/${e.entity_id}`, at: e.created_at, urgent: false,
      title: `${who} emailed about ${first(a?.full_name)}`, detail: e.body.replace(/^Email from [^:]+:\s*/, '').slice(0, 120) });
  }

  // back from ice today
  for (const a of x.applicants) {
    if (a.iced_until === today && !isIced(a)) {
      add({ id: `ice:${a.id}:${a.iced_until}`, kind: 'ice', href: `/applicants/${a.id}`, at: `${today}T08:00:00`, urgent: false,
        title: `${first(a.full_name)} is back from ice`, detail: 'Check in with them' });
    }
  }

  // turned hot in the last day (a new referral that came in hot, or one that heated up): once each time. Replies,
  // outcomes and viewings to record have their own notices above, so those are not said twice
  const dayAgo = new Date(now.getTime() - 86_400_000).toISOString();
  for (const t of x.triage ?? []) {
    if (t.priority !== 'hot' || t.changed_at < dayAgo || ['reply', 'outcome', 'record'].includes(t.next_kind ?? '')) continue;
    const a = byId.get(t.applicant_id);
    if (!a || !isActive(a, now)) continue;
    add({ id: `hot:${t.applicant_id}:${t.changed_at}`, kind: 'hot', href: `/applicants/${t.applicant_id}`, at: t.changed_at, urgent: false,
      title: `Hot: ${first(a.full_name)}`, detail: t.next_words ? `Do next: ${t.next_words}` : null });
  }

  // someone else on the team marked something paid, for a day after
  for (const p of x.paid ?? []) {
    if (p.at < dayAgo) continue;
    add({ id: `paid:${p.id}`, kind: 'paid', href: '/finances?view=paid', at: p.at, urgent: false, title: 'Money in',
      detail: `${p.amount != null ? `${money(p.amount)} from` : 'From'} ${p.payer}, marked paid by ${p.by ?? 'someone on the team'}` });
  }

  return out.sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.at.localeCompare(a.at));
}

/** Which notices are unread: those not marked read on this device. */
export const unreadOf = (list: Notice[], read: ReadonlySet<string>) => list.filter((n) => !read.has(n.id));

// ── What goes to phones (push, sent by the server every 10 minutes) ─

export interface PushMessage { title: string; body: string; url: string; tag: string; keys: string[]; /** how many new things it is about, added to the number on Keel's icon */ n: number }

/** Worth a phone notification as soon as it appears: something new, or a viewing within the hour. Money overdue and
 *  next steps wait for the morning summary. */
export const pushWorthy = (n: Notice) => (n.kind === 'viewing' ? n.urgent : ['bin', 'reply', 'record', 'officer_email', 'email', 'ice', 'hot'].includes(n.kind));

export interface MorningCounts { viewingsToday: number; stepsDue: number; repliesOwed: number; overdue: number }

/** "Today: 2 viewings, 3 next steps due, 1 reply owed" */
export function morningWords(c: MorningCounts): string {
  const parts = [
    c.viewingsToday ? `${c.viewingsToday} ${c.viewingsToday === 1 ? 'viewing' : 'viewings'}` : null,
    c.stepsDue ? `${c.stepsDue} next ${c.stepsDue === 1 ? 'step' : 'steps'} due` : null,
    c.repliesOwed ? `${c.repliesOwed} ${c.repliesOwed === 1 ? 'reply' : 'replies'} owed to officers` : null,
    c.overdue ? `${c.overdue} ${c.overdue === 1 ? 'payment' : 'payments'} late` : null,
  ].filter(Boolean);
  return parts.length ? `Today: ${parts.join(', ')}.` : 'Nothing pressing yet: a good morning to chase new properties.';
}

/** What to send now: each new notice once (more than three at once go as one), and the morning summary on a working
 *  day between 8:30 and 11 (London time, as the server runs in it). `sent` is what has gone before. */
export function pushPlan(notices: Notice[], sent: ReadonlySet<string>, now: Date, morning: MorningCounts): PushMessage[] {
  const fresh = notices.filter((n) => pushWorthy(n) && !sent.has(n.id));
  const out: PushMessage[] = fresh.length > 3
    ? [{ title: `${fresh.length} things need you in Keel`, body: fresh.slice(0, 4).map((n) => n.title).join(' · '), url: '/', tag: 'keel-batch', keys: fresh.map((n) => n.id), n: fresh.length }]
    : fresh.map((n) => ({ title: n.title, body: n.detail ?? 'Open Keel', url: n.href, tag: n.id, keys: [n.id], n: 1 }));
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const mins = now.getHours() * 60 + now.getMinutes();
  const weekday = now.getDay() >= 1 && now.getDay() <= 5;
  if (weekday && mins >= 8 * 60 + 30 && mins < 11 * 60 && !sent.has(`morning:${day}`)) {
    out.push({ title: 'Good morning from Keel', body: morningWords(morning), url: '/', tag: `morning:${day}`, keys: [`morning:${day}`], n: 0 });
  }
  return out;
}
