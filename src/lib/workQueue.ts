// Needs a push (December 2026, FOL-2): one list of every active client who needs someone, whatever the reason. A client is
// on it once, with all their reasons and the one thing to do. Pure: the same rules as the screens each reason comes from
// (followUp.ts, viewings.ts, progress.ts, clientProfile.ts), so nothing here is a second opinion.
//
//   officer   a first reply, a viewing to record or an outcome owed to a housing officer, past its time
//   reply     messaged Keel over 24 hours ago and heard nothing back
//   step      their next step was due before today
//   never     nobody has been in touch since they came in
//   stuck     longer at their stage than Team settings allow
//   cold      nothing at all for the team's cold limit
//   gaps      answers missing that matching needs (on its own, not a reason to chase today)

import type { Applicant, Deal } from './types';
import { isActive } from './search';
import { activeSettings } from './settings';
import { replyGroups } from './followUp';
import { responsesDue } from './viewings';
import { coldDays, isLive, shortAddress, stuckDays } from './progress';
import { isoDay } from './calls';
import { gapsOf } from './prospects';

export type PushReason = 'officer' | 'reply' | 'step' | 'never' | 'stuck' | 'cold' | 'gaps';
export const PUSH_REASONS: ReadonlyArray<{ key: PushReason; label: string }> = [
  { key: 'officer', label: 'Officer waiting' }, { key: 'reply', label: 'Client waiting' }, { key: 'step', label: 'Next step late' },
  { key: 'never', label: 'Never contacted' }, { key: 'stuck', label: 'Stuck' }, { key: 'cold', label: 'Gone cold' }, { key: 'gaps', label: 'Missing answers' },
];
/** Someone is waiting on Keel, or Keel said it would do something by now. */
export const PRESSING: readonly PushReason[] = ['officer', 'reply', 'step'];

export interface PushRow {
  applicant: Applicant;
  reasons: Array<{ key: PushReason; words: string; days: number }>;
  /** what to do, and the card on their page where it is done */
  action: { words: string; card: 'progress' | 'notes' | 'nextstep' | 'suitable' | 'details' };
  /** the longest any of the reasons has been waiting */
  days: number;
  pressing: boolean;
}

const DAY = 86_400_000;
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
const first = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] || 'them';

export function workQueue(applicants: Applicant[], deals: Deal[], lastContactOf: (id: string) => string | null, now = new Date()): PushRow[] {
  const s = activeSettings();
  const today = isoDay(now);
  const byClient = new Map<string, Deal[]>();
  for (const d of deals) { const l = byClient.get(d.applicant_id); if (l) l.push(d); else byClient.set(d.applicant_id, [d]); }
  const waiting = new Map(replyGroups(applicants, lastContactOf, now).overdue.map((w) => [w.applicant.id, w]));
  const owed = new Map<string, ReturnType<typeof responsesDue>>();
  for (const r of responsesDue(applicants, deals, now)) if (r.overdue) owed.set(r.applicant.id, [...(owed.get(r.applicant.id) ?? []), r]);

  const out: PushRow[] = [];
  for (const a of applicants) {
    if (!isActive(a, now)) continue;
    const mine = byClient.get(a.id) ?? [];
    const reasons: PushRow['reasons'] = [];
    const add = (key: PushReason, words: string, n: number) => reasons.push({ key, words, days: Math.max(0, n) });

    const officer = owed.get(a.id)?.[0];
    if (officer) add('officer', officer.kind === 'reply' ? 'The officer has had no reply' : officer.kind === 'outcome' ? 'The officer is owed the viewing\'s outcome' : 'A viewing to record',
      Math.floor((now.getTime() - officer.due.getTime()) / DAY));
    const w = waiting.get(a.id);
    if (w) add('reply', `Messaged ${w.hours < 48 ? `${w.hours} hours` : days(Math.floor(w.hours / 24))} ago, no reply`, Math.floor(w.hours / 24));
    if (a.next_call_at && a.next_call_at < today) {
      const n = Math.round((Date.parse(`${today}T12:00:00`) - Date.parse(`${a.next_call_at}T12:00:00`)) / DAY);
      add('step', `Next step ${days(n)} late`, n);
    }
    const age = Math.floor((now.getTime() - Date.parse(a.created_at)) / DAY);
    if (!w && !a.last_contact_at && !lastContactOf(a.id) && !mine.length && age > s.firstCallWithinDays) add('never', `Never contacted, came in ${days(age)} ago`, age);
    const cold = coldDays(a, mine, now);
    const stuck = cold === null ? stuckDays(a, mine, now) : null;
    if (cold !== null) add('cold', `Nothing for ${days(cold)}`, cold);
    if (stuck !== null) add('stuck', `Stuck for ${days(stuck)}`, stuck);
    const gaps = gapsOf(a);
    if (gaps.length) add('gaps', `Missing: ${gaps.join(', ')}`, 0);
    if (!reasons.length) continue;

    const name = first(a.full_name);
    const has = (k: PushReason) => reasons.some((r) => r.key === k);
    const live = mine.find(isLive);
    const action: PushRow['action'] = officer
      ? { words: officer.kind === 'reply' ? `Reply to ${first(a.officer_name) === 'them' ? 'their officer' : first(a.officer_name)}` : officer.kind === 'outcome' ? 'Tell the officer how it went' : 'Record how the viewing went', card: 'progress' }
      : has('reply') ? { words: `Reply to ${name}`, card: 'notes' }
        : has('step') ? { words: a.next_step?.trim() || `Get in touch with ${name}`, card: 'nextstep' }
          : has('cold') ? { words: `Check in with ${name}, or close them`, card: 'notes' }
            : has('never') ? { words: `Get in touch with ${name}`, card: 'notes' }
              : has('stuck') ? (live ? { words: `Chase ${shortAddress(live.address)}`, card: 'progress' } : { words: `Send ${name} a home`, card: 'suitable' })
                : { words: `Ask ${name}`, card: 'details' };
    out.push({ applicant: a, reasons, action, days: Math.max(...reasons.map((r) => r.days)), pressing: reasons.some((r) => PRESSING.includes(r.key)) });
  }
  const order = PUSH_REASONS.map((r) => r.key);
  const rank = (r: PushRow) => Math.min(...r.reasons.map((x) => order.indexOf(x.key)));
  return out.sort((x, y) => rank(x) - rank(y) || y.days - x.days || x.applicant.full_name.localeCompare(y.applicant.full_name));
}

/** The rows for one reason, or everyone worth chasing today: missing answers alone wait behind their own button. */
export const pushRows = (rows: PushRow[], reason: PushReason | 'all') =>
  rows.filter((r) => (reason === 'all' ? r.reasons.some((x) => x.key !== 'gaps') : r.reasons.some((x) => x.key === reason)));
