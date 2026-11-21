// WhatsApp outreach and what came of it (refinement item 7, migration 0043): applicants.last_outreach_at and
// applicants.outreach_status.
//   sent             Keel messaged them on WhatsApp (every WhatsApp send from Keel sets it, or it is marked by hand)
//   replied          they answered: a message from them in the Bin, a call from them, or marked by hand
//   no_reply         marked by hand, or Sent with nothing back for Team settings `outreach.noReplyDays` (read, not written)
//   not_on_whatsapp  their number is not on WhatsApp: phone or text instead
//   ai_locked        WhatsApp's AI lock stopped the message going
// With `outreach.lostAfterDays` set, an active client with no reply that long moves to Lost each morning
// (netlify/functions/outreach-lost.ts), each with a line on their timeline. Never one on ice, with a viewing booked or
// further, or with anything from them, or a note or call about them, since the message.

import type { Activity, Applicant, Deal, OutreachStatus } from './types';
import { isActive, isIced } from './search';
import { shortDate, toE164 } from './format';

export const OUTREACH_STATUSES: OutreachStatus[] = ['sent', 'replied', 'no_reply', 'not_on_whatsapp', 'ai_locked'];
export const OUTREACH_WORDS: Record<OutreachStatus, string> = {
  sent: 'Messaged', replied: 'Replied', no_reply: 'No reply', not_on_whatsapp: 'Not on WhatsApp', ai_locked: 'AI locked',
};

const DAY = 86_400_000;
const ago = (iso: string, now: Date) => Math.floor((now.getTime() - Date.parse(iso)) / DAY);

/** Whether 0043 is in, as far as this client's record shows. */
export const hasOutreach = (a: Applicant) => 'outreach_status' in a;

export interface OutreachState {
  /** what to show: Sent becomes No reply once noReplyDays pass with nothing back */
  status: OutreachStatus;
  /** whole days since the last message, when there was one */
  days: number | null;
  /** "No reply, messaged 14 Nov (7 days)" */
  words: string;
}

/** Their outreach as it stands today, or null when they were never messaged. */
export function outreachOf(a: Pick<Applicant, 'outreach_status' | 'last_outreach_at' | 'last_inbound_at'>, noReplyDays: number, now = new Date()): OutreachState | null {
  const at = a.last_outreach_at ?? null;
  let status = a.outreach_status ?? (at ? 'sent' : null);
  if (!status) return null;
  const days = at ? ago(at, now) : null;
  // a message from them after ours is a reply, whatever was marked
  if ((status === 'sent' || status === 'no_reply') && at && a.last_inbound_at && a.last_inbound_at > at) status = 'replied';
  if (status === 'sent' && days !== null && noReplyDays > 0 && days >= noReplyDays) status = 'no_reply';
  const when = at ? `${status === 'replied' ? 'last messaged' : 'messaged'} ${shortDate(at)}${days !== null && status !== 'replied' ? ` (${days === 0 ? 'today' : days === 1 ? '1 day' : `${days} days`})` : ''}` : null;
  return { status, days, words: [OUTREACH_WORDS[status], when].filter(Boolean).join(', ') };
}

const LIVE: Deal['status'][] = ['viewing', 'viewed', 'offered', 'accepted', 'moved_in'];

export interface OutreachLost { id: string; stage: Applicant['stage']; firstName: string; sentAt: string; days: number; body: string }

/** The active clients whose outreach has gone unanswered for `lostAfterDays`: who moves to Lost this morning. Only
 *  clients messaged and never answered: nothing from them since (the Bin, a call), no note or call about them since,
 *  not on ice, and no viewing booked or further. Empty when the move is off (0 days). */
export function outreachLostDue(applicants: Applicant[], deals: Pick<Deal, 'applicant_id' | 'status'>[], activities: Pick<Activity, 'entity_id' | 'kind' | 'created_at'>[],
  settings: { noReplyDays: number; lostAfterDays: number }, now = new Date()): OutreachLost[] {
  const n = Math.floor(settings.lostAfterDays);
  if (!(n > 0)) return [];
  // the newest note or call about each client
  const touched = new Map<string, string>();
  for (const x of activities) {
    if (x.kind !== 'contact' && x.kind !== 'note' && x.kind !== 'call') continue;
    if ((touched.get(x.entity_id) ?? '') < x.created_at) touched.set(x.entity_id, x.created_at);
  }
  const live = new Set(deals.filter((d) => LIVE.includes(d.status)).map((d) => d.applicant_id));
  const out: OutreachLost[] = [];
  for (const a of applicants) {
    const at = a.last_outreach_at;
    if (!at || !isActive(a) || isIced(a, now) || live.has(a.id)) continue;
    const st = outreachOf(a, settings.noReplyDays, now);
    if (!st || (st.status !== 'sent' && st.status !== 'no_reply')) continue;
    if (st.days === null || st.days < n) continue;
    if ((touched.get(a.id) ?? '') > at) continue;
    out.push({
      id: a.id, stage: a.stage, firstName: a.full_name.trim().split(/\s+/)[0] ?? '', sentAt: at, days: st.days,
      body: `Stage ${a.stage} → lost (no reply to WhatsApp sent ${shortDate(at)}, ${st.days} days ago)`,
    });
  }
  return out;
}

const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z' -]/g, ' ').replace(/\s+/g, ' ').trim();

/** Results of outreach done outside Keel, pasted one client a line (a mobile number, a name, or both): each line
 *  matched to one client by their number, else their full name, else the one client whose full name is in the line.
 *  A line that fits nobody, or more than one client, is handed back unmatched. */
export function readOutreachPaste(text: string, applicants: Pick<Applicant, 'id' | 'full_name' | 'phone'>[]): { matched: string[]; unmatched: string[] } {
  const byPhone = new Map<string, string[]>();
  const byName = new Map<string, string[]>();
  for (const a of applicants) {
    const p = a.phone ? toE164(a.phone) : null;
    if (p) byPhone.set(p, [...(byPhone.get(p) ?? []), a.id]);
    const n = nameKey(a.full_name);
    if (n) byName.set(n, [...(byName.get(n) ?? []), a.id]);
  }
  const matched = new Set<string>();
  const unmatched: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const phones = (line.match(/\+?\d[\d\s()-]{8,}\d/g) ?? []).map((x) => toE164(x)).filter((x): x is string => !!x);
    const viaPhone = phones.flatMap((p) => byPhone.get(p) ?? []);
    const name = nameKey(line.replace(/\+?\d[\d\s()-]{8,}\d/g, ' '));
    const exact = name ? byName.get(name) ?? [] : [];
    const within = !viaPhone.length && !exact.length && name.includes(' ')
      ? [...byName].filter(([n]) => n.includes(' ') && ` ${name} `.includes(` ${n} `)).flatMap(([, ids]) => ids) : [];
    const ids = [...new Set(viaPhone.length ? viaPhone : exact.length ? exact : within)];
    if (ids.length === 1) matched.add(ids[0]);
    else unmatched.push(line);
  }
  return { matched: [...matched], unmatched };
}
