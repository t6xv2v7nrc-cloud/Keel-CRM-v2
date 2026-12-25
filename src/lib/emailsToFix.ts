// Email addresses already saved that would not arrive (December 2026): on clients still being housed, their officers and
// the officer list. Ones someone has said are right as they are (`useKeptEmails`) are left out. Shown on the Pipeline as Emails to fix; nothing is changed until someone presses the button.

import type { Applicant } from './types';
import { statusOf } from './councils';
import type { OfficerRecord } from './councils';
import { emailProblem, meantEmail } from './email';
import { stillToHouse } from './search';

export interface BadEmail {
  key: string;
  who: string;
  /** "Client's email", "Their officer's email" */
  what: string;
  field: 'email' | 'officer_email' | 'send_to_mailbox';
  value: string;
  wrong: string;
  meant: string | null;
  applicant: Applicant | null;
  officer: OfficerRecord | null;
}

export function emailsToFix(applicants: Applicant[], officers: OfficerRecord[], kept: ReadonlySet<string> = new Set()): BadEmail[] {
  const out: BadEmail[] = [];
  const check = (x: Omit<BadEmail, 'wrong' | 'meant' | 'value'> & { value: string | null | undefined }) => {
    const wrong = emailProblem(x.value);
    if (wrong && x.value && !kept.has(x.value.trim().toLowerCase())) out.push({ ...x, value: x.value, wrong, meant: meantEmail(x.value) });
  };
  for (const a of applicants) {
    if (!stillToHouse(a)) continue;
    check({ key: `c:${a.id}`, who: a.full_name, what: 'Their email', field: 'email', value: a.email, applicant: a, officer: null });
    check({ key: `o:${a.id}`, who: a.full_name, what: "Their officer's email", field: 'officer_email', value: a.officer_email, applicant: a, officer: null });
  }
  for (const o of officers) {
    if (['left', 'opted_out'].includes(statusOf(o))) continue;
    const who = o.name ?? o.council ?? 'Officer';
    check({ key: `l:${o.id}`, who, what: 'Officer list', field: 'email', value: o.email, applicant: null, officer: o });
    check({ key: `m:${o.id}`, who, what: 'Officer list, team mailbox', field: 'send_to_mailbox', value: o.send_to_mailbox, applicant: null, officer: o });
  }
  return out;
}
