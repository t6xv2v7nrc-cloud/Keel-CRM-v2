// Reading a mailbox for its dealings with councils (outlook.ts fetches, this sorts, hooks.ts keeps them in
// council_emails, 0046). Only the outside of each email: who, when, the subject and its thread. Never the email itself,
// and never an email with anyone who is not a council: everything else in the mailbox is passed over.

import { councilOfEmail } from './councilPlaces';
import { addressOf, domainOf, isCouncilAddress } from './outlookMail';
import type { GraphMessage } from './outlookMail';

export type MailKind = 'mailer' | 'email' | 'auto' | 'bounce';
export interface CouncilMailRow {
  message_id: string;
  address: string;
  direction: 'sent' | 'received';
  name: string | null;
  at: string;
  subject: string | null;
  kind: MailKind;
  thread: string | null;
  link: string | null;
}

/** Government, but not a council. */
const CENTRAL = /(^|\.)(dwp|hmrc|homeoffice|justice|hmcts|education|dvla|dvsa|companieshouse|communities|levellingup|cabinetoffice|service|notifications|nhs|police|ons|parliament|ofgem|voa|landregistry)\.gov\.uk$/;
/** Whether an address counts: a council on Keel's list, or one an officer on the list uses, or another council's. */
export const countsAsCouncil = (address: string, officerDomains: ReadonlySet<string>) =>
  isCouncilAddress(address, officerDomains) && !CENTRAL.test(domainOf(address)) || (!!councilOfEmail(address) && !/^(?:no-?reply|do-?not-?reply|donotreply|mailer-daemon|postmaster)\b/i.test(address));

const BOUNCED = /^(?:undeliver(?:able|ed)|delivery (?:status notification|has failed|failure)|mail delivery (?:failed|failure)|returned mail|failure notice)/i;
const AUTO = /^(?:automatic reply|auto(?:matic)?[- ]?(?:reply|response)|out of (?:the )?office|autoreply)\b/i;
/** A property list going out, by its subject: today's "Keel Lettings - Available units", and the older ways Keel wrote it. */
const MAILER = /\bavailable (?:units?|properties|homes)\b|\bproperties available\b|^\[[^\]]+\]\s*\|/i;
const REPLY = /^\s*(?:re|fw|fwd)\s*:/i;
/** A subject without its Re: and Fw:, to tie a reply to the email it answers. */
export const plainSubject = (s: string | null | undefined) => (s ?? '').replace(/^(?:\s*(?:re|fw|fwd)\s*:\s*)+/i, '').replace(/\s+/g, ' ').trim().toLowerCase();
/** A list that reaches this many councils at once is a mailer whatever its subject. */
const MANY = 5;
const EMAIL = /[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;

const idOf = (m: GraphMessage) => (m.internetMessageId || m.id).trim();

/** The council addresses an email was sent to (To, Cc and Bcc), a row each. */
export function sentRows(m: GraphMessage, officerDomains: ReadonlySet<string>, own: ReadonlySet<string>): CouncilMailRow[] {
  if (!m.sentDateTime) return [];
  const to = new Map<string, string | null>();
  for (const r of [...(m.toRecipients ?? []), ...(m.ccRecipients ?? []), ...(m.bccRecipients ?? [])]) {
    const a = addressOf(r);
    if (a && !own.has(a.address) && countsAsCouncil(a.address, officerDomains)) to.set(a.address, a.name && !a.name.includes('@') ? a.name : to.get(a.address) ?? null);
  }
  const subject = m.subject?.trim() || null;
  const councils = new Set([...to.keys()].map((a) => councilOfEmail(a)?.name ?? domainOf(a)));
  const kind: MailKind = !REPLY.test(subject ?? '') && (MAILER.test(subject ?? '') || councils.size >= MANY) ? 'mailer' : 'email';
  return [...to].map(([address, name]) => ({ message_id: idOf(m), address, direction: 'sent', name, at: m.sentDateTime!, subject, kind, thread: m.conversationId ?? null, link: m.webLink ?? null }));
}

/** An email from a council, or a notice that one to a council could not be delivered. */
export function receivedRows(m: GraphMessage, officerDomains: ReadonlySet<string>, own: ReadonlySet<string>): CouncilMailRow[] {
  const from = addressOf(m.from);
  if (!m.receivedDateTime || !from || own.has(from.address)) return [];
  const subject = m.subject?.trim() || null;
  const base = { message_id: idOf(m), direction: 'received' as const, at: m.receivedDateTime, subject, thread: m.conversationId ?? null, link: m.webLink ?? null };
  if (BOUNCED.test(subject ?? '')) {
    // the notice's first lines name the address: that is all that is read from them
    const failed = [...new Set((`${m.bodyPreview ?? ''}`.match(EMAIL) ?? []).map((x) => x.toLowerCase()))].filter((a) => !own.has(a) && countsAsCouncil(a, officerDomains));
    return failed.map((address) => ({ ...base, address, name: null, kind: 'bounce' as const }));
  }
  if (!countsAsCouncil(from.address, officerDomains)) return [];
  return [{ ...base, address: from.address, name: from.name && !from.name.includes('@') ? from.name : null, kind: AUTO.test(subject ?? '') ? 'auto' as const : 'email' as const }];
}
