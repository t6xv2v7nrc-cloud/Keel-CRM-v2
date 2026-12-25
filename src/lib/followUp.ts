// Awaiting reply (brief C1; December 2026, nothing leaves the list by itself): clients who messaged Keel, or were handed
// over by the WhatsApp AI, and have heard nothing back. Their message is when it arrived in the Bin
// (applicants.last_inbound_at, 0037; before 0037, when they first got in touch); Keel's reply is the newest of a contact
// note, a call, a WhatsApp send (activities) or last_contact_at. A plain note is not a reply. Three groups:
//   waiting     under 24 hours
//   overdue     24 hours to Team settings `responses.watchDays` (14 days): shown in red, chased
//   unrecorded  longer than that: "No reply recorded". Most were answered outside Keel, so they are listed to be ticked
//               off or answered, but not chased (no notifications, no late count)
// Clients on ice, housed or lost are in none of them.

import type { Applicant } from './types';
import { isActive } from './search';
import { activeSettings } from './settings';

export const REPLY_WITHIN_HOURS = 24;

export interface Awaiting {
  applicant: Applicant;
  /** when their message arrived */
  since: string;
  /** hours they have waited */
  hours: number;
  /** waited 24 hours or more: shown in red */
  late: boolean;
}
export interface ReplyGroups { waiting: Awaiting[]; overdue: Awaiting[]; unrecorded: Awaiting[] }

/** When the client last messaged Keel: recorded (0037), else when they first got in touch. */
export const lastInboundOf = (a: Applicant): string | null => a.last_inbound_at ?? ('last_inbound_at' in a ? null : a.created_at);

/** Every active client whose last message has no reply on record, in the three groups, longest waiting first.
 *  `lastContactOf` gives the newest contact on their timeline (useLastContacts); last_contact_at counts too. */
export function replyGroups(applicants: Applicant[], lastContactOf: (id: string) => string | null = () => null, now = new Date()): ReplyGroups {
  const watch = activeSettings().responses.watchDays * 86_400_000;
  const out: ReplyGroups = { waiting: [], overdue: [], unrecorded: [] };
  for (const a of applicants) {
    if (!isActive(a, now)) continue;
    const since = lastInboundOf(a);
    if (!since) continue;
    const at = Date.parse(since);
    if (!Number.isFinite(at) || at > now.getTime() + 60_000) continue;
    const replies = [a.last_contact_at, lastContactOf(a.id)].filter((x): x is string => !!x).map(Date.parse).filter(Number.isFinite);
    if (replies.some((r) => r >= at)) continue;
    const hours = Math.max(0, Math.floor((now.getTime() - at) / 3_600_000));
    const late = hours >= REPLY_WITHIN_HOURS;
    (now.getTime() - at > watch ? out.unrecorded : late ? out.overdue : out.waiting).push({ applicant: a, since, hours, late });
  }
  for (const list of [out.waiting, out.overdue, out.unrecorded]) list.sort((x, y) => y.hours - x.hours);
  return out;
}

/** Everyone still being chased: waiting and overdue, longest waiting first. */
export function awaitingReply(applicants: Applicant[], lastContactOf: (id: string) => string | null = () => null, now = new Date()): Awaiting[] {
  const g = replyGroups(applicants, lastContactOf, now);
  return [...g.overdue, ...g.waiting];
}

/** "Waiting 30 hours", "Waiting 2 days", "Messaged 3 hours ago". */
export function waitWords(w: Pick<Awaiting, 'hours' | 'late'>): string {
  if (!w.late) return w.hours < 1 ? 'Messaged just now' : `Messaged ${w.hours} ${w.hours === 1 ? 'hour' : 'hours'} ago`;
  return w.hours < 48 ? `Waiting ${w.hours} hours` : `Waiting ${Math.floor(w.hours / 24)} days`;
}
