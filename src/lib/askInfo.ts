// Asking a client for what is missing (28 December 2026, his ask: "when there's a need info give me the option to send an
// email or WhatsApp"). One message with only the questions Keel has no answer to, in words a client understands, numbered so
// that whoever carries on the chat (a person, or Meta AI in WhatsApp Business) can go through them one by one.
//
//   questionsFor   what is missing for this client (asked for them), what their notes already say (saved, not asked), and
//                  what else could be asked
//   askText        the message, from the team's wording (Team settings, WhatsApp message)
//   askedNote      the line for their timeline: what was asked, never what they answered
//   askedState     whether they were asked and have not been heard from since
//
// Pure: no React, no Supabase. Asking is not sending homes, so it never touches their WhatsApp outreach (0043).

import { matchingGaps, needsInfo, sureAnswersOf } from './clientProfile';
import type { LastContact } from './contacts';
import { clientNeeds } from './propertyMatch';
import { activeSettings } from './settings';
import { placeholder } from './template';
import { signedOff } from './whatsapp';
import type { Suggestion } from './readNotes';
import type { Applicant } from './types';

export type AskKey = 'who' | 'age' | 'uc' | 'health' | 'cap' | 'council' | 'area' | 'beds' | 'work' | 'topup' | 'moveby' | 'now' | 'phone' | 'email';
export interface AskQuestion { key: AskKey; /** on the button, and on their timeline */ label: string; /** in the message */ ask: string }

const Q: Record<AskKey, [label: string, ask: string]> = {
  who: ['Who is moving in', 'Who will live there with you? If you have children, how old are they?'],
  age: ['Age', 'How old are you?'],
  uc: ['Universal Credit', 'Do you get Universal Credit or Housing Benefit?'],
  health: ['PIP or LCWRA', 'Do you get PIP, or the health part of Universal Credit (LCWRA)?'],
  cap: ['Benefit cap', 'Is your Universal Credit cut by the benefit cap? Not sure is fine.'],
  council: ['Council', 'Which council are you with?'],
  area: ['Where they want to live', 'Which areas would you like to live in?'],
  beds: ['Bedrooms', 'How many bedrooms do you need?'],
  work: ['Work', 'Do you work? If so, full time or part time?'],
  topup: ['Top-up', 'If the rent is a little over what your benefits pay, how much could you add each month?'],
  moveby: ['Move date', 'When do you need to move by?'],
  now: ['Where they live now', 'Where are you living now: renting, with family, in temporary accommodation?'],
  phone: ['Mobile number', 'What is the best mobile number for you?'],
  email: ['Email', 'What is your email address?'],
};
const question = (key: AskKey): AskQuestion => ({ key, label: Q[key][0], ask: Q[key][1] });

/** The words needsInfo and matchingGaps use, and the question each one is. */
const FROM: Record<string, AskKey> = {
  UC: 'uc', household: 'who', age: 'age', council: 'council',
  'Postcode area': 'area', 'Who is moving in': 'who', 'Age band': 'age', 'Benefit cap': 'cap', 'PIP or LCWRA': 'health',
};
const ORDER: AskKey[] = ['who', 'age', 'uc', 'health', 'cap', 'council', 'area'];

const gapsAsked = (a: Applicant) => new Set([...needsInfo(a), ...matchingGaps(a)].map((w) => FROM[w]).filter(Boolean));

export function questionsFor(a: Applicant): { missing: AskQuestion[]; found: Suggestion[]; more: AskQuestion[] } {
  // nobody is asked what they have already told Keel: what their notes say counts as answered, and is offered to save
  const sure = sureAnswersOf(a);
  const before = gapsAsked(a);
  const gone = sure.length ? gapsAsked(Object.assign({}, a, ...sure.map((s) => s.patch)) as Applicant) : before;
  const more: Array<[AskKey, boolean]> = [
    ['beds', a.bedrooms_needed == null && !clientNeeds(a).beds],
    ['work', !a.work_status],
    ['topup', a.max_top_up == null],
    ['moveby', !a.move_by],
    ['now', !a.housing_situation?.trim()],
    ['phone', !a.phone?.trim()],
    ['email', !a.email?.trim()],
  ];
  return {
    missing: ORDER.filter((k) => gone.has(k)).map(question), found: sure,
    more: [...ORDER.filter((k) => before.has(k) && !gone.has(k)), ...more.filter(([, on]) => on).map(([k]) => k)].map(question),
  };
}

export const ASK_SUBJECT = 'A few details so we can find you a home';

/** The message: from the team's wording, with the questions numbered (one alone needs no number). */
export function askText(clientName: string, questions: AskQuestion[], myName: string | null, template = activeSettings().askMessage): string {
  const list = questions.length === 1 ? questions[0].ask : questions.map((q, i) => `${i + 1}. ${q.ask}`).join('\n');
  const name = myName?.trim() ?? '';
  // "this is {my name} from Keel Lettings" with no name saved: "this is Keel Lettings"
  const text = name ? template : template.replace(/\{\s*my[\s_]+name\s*\}\s+(from|at)\s+/gi, '');
  const put = (t: string, key: string, v: string) => t.replace(placeholder(key), () => v);
  return signedOff(put(put(put(text, 'first name', clientName.trim().split(/\s+/)[0] || 'there'), 'my name', name), 'questions', list));
}

const ASKED = 'Asked for: ';
/** Read back, whether it was asked by itself or in a warm-up ("Warm-up 1 of 2: asked for: age"). */
const ASKED_READ = /^(?:Warm-up \d+ of \d+: )?asked for: (.*)$/is;
/** "Asked for: age, council": what goes on their timeline. */
export const askedNote = (questions: AskQuestion[]) => ASKED + questions.map((q) => (/^(PIP|Universal)/.test(q.label) ? q.label : q.label.charAt(0).toLowerCase() + q.label.slice(1))).join(', ');

/** Asked, and nothing heard or said since: when, how and for what; null otherwise. `last` is the newest contact with them. */
export function askedState(a: Pick<Applicant, 'last_inbound_at'>, last: LastContact | null | undefined): { at: string; channel: LastContact['channel']; what: string } | null {
  const what = ASKED_READ.exec(last?.text ?? '')?.[1];
  if (!last || what === undefined) return null;
  if (a.last_inbound_at && Date.parse(a.last_inbound_at) > Date.parse(last.at)) return null;
  return { at: last.at, channel: last.channel, what };
}
