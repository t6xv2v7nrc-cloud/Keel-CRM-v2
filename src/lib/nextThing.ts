// The one thing to do, in words for a button (1 January 2027): each page opens on it, boxed in pen. `triageOf` decides what
// it is (triage.ts); this only says it: a heading, why in a sentence, and a button that says what it does.

import type { Applicant } from './types';
import type { ActionKind, TriageAction } from './triage';

const first = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] ?? '';

export interface NextWords {
  /** what it is, as a heading on the client's own page: "Record how the viewing went" */
  heading: string;
  /** why, and when it was due: "West Green Road, Thu 31 Dec, 1:19pm" */
  line: string;
  /** the button: "Record the viewing" */
  button: string;
}

/** What to press for each kind of thing to do. The officer and client go by first name. */
export function nextWords(a: Pick<Applicant, 'full_name' | 'officer_name'>, t: Pick<TriageAction, 'kind' | 'words' | 'why' | 'late'>): NextWords {
  const name = first(a.full_name) || 'them';
  const officer = first(a.officer_name) || 'their officer';
  const say: Record<ActionKind, [string, string]> = {
    reply: [`Reply to ${officer}`, `Reply to ${officer}`],
    record: ['Record how the viewing went', 'Record the viewing'],
    outcome: [`Tell ${officer} how the viewing went`, `Tell ${officer}`],
    viewing: ['Confirm the viewing', 'Confirm the viewing'],
    offer: ['Get an answer on the offer', 'Open the offer'],
    movein: [`Get ${name} moved in`, 'Open move-in checks'],
    step: [t.words, 'Open the next step'],
    send: [t.words, 'See the homes to send'],
    ask: [t.words, t.words.startsWith('Wait') ? 'See what was asked' : `Ask ${name}`],
    chase: [`Chase ${name}`, `Chase ${name}`],
    source: [t.words, 'Look for a home'],
    checkin: [`Check in with ${name}`, `Check in with ${name}`],
  };
  const [heading, button] = say[t.kind];
  return { heading, line: t.why, button };
}

/** Where it is done: the reply is drafted at the top of their page, the rest in the card each is done on. */
export const nextLink = (id: string, t: Pick<TriageAction, 'kind' | 'card'>): string => (t.kind === 'reply' ? `/applicants/${id}` : `/applicants/${id}#${t.card}`);

/** The same as a sentence or two for Home, where whose it is has to be said as well: "Alex is waiting for a first reply
 *  about Ben. It was due 1pm on Thursday." */
export function nextSentence(a: Pick<Applicant, 'full_name' | 'officer_name'>, t: Pick<TriageAction, 'kind' | 'words' | 'why'>): string {
  const name = first(a.full_name) || 'Someone';
  const officer = first(a.officer_name) || 'Their officer';
  const end = (w: string) => (/[.?!]$/.test(w) ? w : `${w}.`);
  if (t.kind === 'reply') return `${officer} is waiting for a first reply about ${name}. ${end(t.why.replace(/^First reply was due /, 'It was due ').replace(/^First reply /, 'It is due '))}`;
  if (t.kind === 'record') return `${name}'s viewing has been and gone: ${end(t.why)}`;
  if (t.kind === 'outcome') return `${officer} is waiting to hear how ${name}'s viewing went. ${end(t.why)}`;
  return `${end(t.words)} ${end(t.why)}`;
}
