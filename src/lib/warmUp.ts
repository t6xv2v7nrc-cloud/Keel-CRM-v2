// Warm up (31 December 2026, his brief): for a client who has cooled off, where they stand and what still needs doing before
// Keel can fairly close them. Nothing here sends anything, and nothing closes by itself.
//
//   tries       each try is a contact on their timeline that opens "Warm-up 1 of 2: ...", written by `tryNote` and read back
//               by `readTry`, the way askInfo.ts keeps what was asked. No migration. A try is not a conversation, so it does
//               not start the quiet count again (`realContacts`), and only tries since they last spoke to us count.
//   standing    never     nothing from us is logged: answer them. Always first, and never OK to close
//               close     every step below is done: OK to close
//               worth     a home fits now, or a housing officer sent them
//               more      we have tried, but not enough to give up
//   steps       can we reach them, what are we missing, have we got anything, have we tried enough, has their officer been told
//   closing     `closeCheck`: some reasons need no steps (they found somewhere, the council placed them, a duplicate, they
//               said no); `sureAbout`: homeless tonight or in temporary accommodation is asked once more
//   drafts      one for each case, in the team's words (Team settings). A home is only mentioned when the matching rules found
//               one, and the health question is left to Ask them: a draft never mentions health or anything in the notes
//
// Pure: no React, no Supabase.

import type { Activity, Applicant, Call, Deal } from './types';
import { lastContacts, readNote } from './contacts';
import type { Channel, LastContact } from './contacts';
import { quietOf } from './buckets';
import type { Quiet } from './buckets';
import { gapWords } from './clientProfile';
import { gapsOf } from './prospects';
import { bestForClient, HIDDEN_WORDS, hiddenForApplicant, matchesForApplicant, overTheirLha } from './matchRules';
import type { Hidden, RuleOptions, RuleProperty } from './matchRules';
import { outOfAreaOf } from './propertyMatch';
import { sizeKnown } from './binProcess';
import { fromHousingOfficer } from './money';
import { wasSent } from './progress';
import { isEmail } from './email';
import { signedOff, waNumber } from './whatsapp';
import { placeholder } from './template';
import { questionsFor } from './askInfo';
import type { AskQuestion } from './askInfo';
import { activeSettings } from './settings';
import { signature } from './business';
import { addDays, isoDay } from './calls';
import { shortDate, shortDay } from './format';

// ── Tries ───────────────────────────────────────────────────────────

export type Line = Pick<Activity, 'entity_type' | 'entity_id' | 'kind' | 'body' | 'created_at'> & { actor?: string | null };
export interface Try { at: string; /** YYYY-MM-DD */ day: string; n: number; of: number; what: string; channel: Channel; actor: string | null }

const OPENING = /^Warm-up (\d+) of (\d+): (.*)$/s;
/** "Warm-up 1 of 2: asked if they still need a home": what goes on their timeline, after how it was sent. */
export const tryNote = (n: number, of: number, what: string) => `Warm-up ${n} of ${Math.max(n, of)}: ${what.trim()}`;
export function readTry(line: Pick<Activity, 'kind' | 'body' | 'created_at'> & { actor?: string | null }): Try | null {
  if (line.kind !== 'contact') return null;
  const said = readNote(line);
  const m = said ? OPENING.exec(said.text) : null;
  return m ? { at: line.created_at, day: isoDay(new Date(line.created_at)), n: Number(m[1]), of: Number(m[2]), what: m[3], channel: said!.channel, actor: line.actor ?? null } : null;
}

/** Every client's tries, oldest first. */
export function triesOf(lines: Line[]): Map<string, Try[]> {
  const out = new Map<string, Try[]>();
  for (const l of lines) {
    if (l.entity_type !== 'applicant') continue;
    const t = readTry(l);
    if (t) out.set(l.entity_id, [...(out.get(l.entity_id) ?? []), t]);
  }
  for (const list of out.values()) list.sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
  return out;
}

/** Homes sent in a warm-up leave a WhatsApp line each, as any send does: part of that try, not a conversation. */
const partOfTry = (l: Line, tries: Map<string, Try[]>) => l.kind === 'whatsapp' && (tries.get(l.entity_id) ?? []).some((t) => Math.abs(Date.parse(t.at) - Date.parse(l.created_at)) < 5 * 60_000);
/** Keel's newest real contact with each client: every contact but the warm-up tries. */
export function realContacts(lines: Line[], calls: Array<Pick<Call, 'applicant_id' | 'created_at' | 'notes'>> = []): Map<string, LastContact> {
  const tries = triesOf(lines);
  return lastContacts(lines.filter((l) => !readTry(l) && !partOfTry(l, tries)), calls);
}

/** The tries that count now: since they last spoke to us, or we to them. An old spell's are over. */
export const triesNow = (tries: Try[], quiet: Pick<Quiet, 'since'>): Try[] => tries.filter((t) => Date.parse(t.at) > Date.parse(quiet.since));
const daysOf = (tries: Try[]) => [...new Set(tries.map((t) => t.day))].sort();

/** Which number the next try is: two on one day are the same try. */
export function nextTry(tries: Try[], today = isoDay(new Date())): number {
  const days = daysOf(tries);
  return days.includes(today) ? days.length : days.length + 1;
}

// ── What we have for them ───────────────────────────────────────────

export interface Stock<P extends RuleProperty = RuleProperty> {
  /** the best few that fit now: what a message may offer */
  homes: P[];
  /** when nothing fits, the one thing most in the way, in words */
  inTheWay: string | null;
}
/** The homes that fit one client now, from the matching rules; when none do, what is most in the way. For someone on
 *  screen only: it runs the matching. */
export function stockFor<P extends RuleProperty>(a: Applicant, available: P[], opts: RuleOptions = {}): Stock<P> {
  const fits = matchesForApplicant(a, available, opts).filter((m) => !m.property.not_ready_at && !overTheirLha(m.match));
  const homes = bestForClient(a, fits.filter((m) => sizeKnown(m.match))).map((m) => m.property);
  if (homes.length) return { homes, inTheWay: null };
  // one nobody has recorded the size of is only a maybe: never offered in a message
  if (fits.length) return { homes, inTheWay: fits.length === 1 ? 'one might, but its size is not recorded' : `${fits.length} might, but their size is not recorded` };
  const { total, ...by } = hiddenForApplicant(a, available, opts);
  const top = total ? (Object.entries(by) as Array<[Hidden, number]>).sort((x, y) => y[1] - x[1])[0] : null;
  return { homes, inTheWay: top ? HIDDEN_WORDS[top[0]] : null };
}

// ── Where they stand ────────────────────────────────────────────────

export type Standing = 'never' | 'worth' | 'more' | 'close';
export const STANDINGS: Record<Standing, { label: string; words: string }> = {
  never: { label: 'Never answered', words: 'Nothing from us is logged. Answer them first.' },
  worth: { label: 'Worth warming', words: 'There is a good reason to try again.' },
  more: { label: 'One more try', words: 'We have tried, but not enough to give up.' },
  close: { label: 'OK to close', words: 'We have done our part.' },
};

export type StepKey = 'reach' | 'missing' | 'homes' | 'tries' | 'officer';
export interface WarmStep { key: StepKey; label: string; /** wait: ours is done, theirs is not */ state: 'done' | 'wait' | 'todo'; words: string; /** what is left, for the closing panel */ left: string | null }

export interface WarmUpInput {
  deals: Deal[];
  /** this client's lines: contacts and notes */
  lines: Line[];
  calls?: Array<Pick<Call, 'applicant_id' | 'created_at' | 'notes'>>;
  stock: Stock;
  now?: Date;
}
export interface WarmUp {
  standing: Standing;
  /** "Worth warming: 2 homes fit now" */
  why: string;
  quiet: Quiet;
  tries: Try[];
  /** which number the next one is, and out of how many */
  next: { n: number; of: number };
  /** when they have had long enough to answer (YYYY-MM-DD), once there have been enough tries */
  answerBy: string | null;
  steps: WarmStep[];
  /** what is still to do before closing, in a few words each */
  left: string[];
  /** the message that fits, and the others that could be sent */
  draft: DraftKind;
  drafts: DraftKind[];
}

const TOLD = 'Told their officer: ';
/** The line that says the officer who sent them knows they have gone quiet. A plain note: it is not contact with the client. */
export const officerTold = (what = 'we cannot reach them') => TOLD + what;
const ASKED = /^(?:Warm-up \d+ of \d+: )?asked for: ?(.*)$/is;
const homesWords = (n: number) => `${n} ${n === 1 ? 'home' : 'homes'}`;
const list = (days: string[]) => { const w = days.map((d) => shortDay(`${d}T12:00:00`)); return w.length < 2 ? w.join('') : `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}`; };

export function warmUp(a: Applicant, x: WarmUpInput): WarmUp {
  const now = x.now ?? new Date();
  const today = isoDay(now);
  const rules = activeSettings().warmUp;
  const need = Math.max(1, rules.tries);
  const lines = x.lines.filter((l) => l.entity_type === 'applicant' && l.entity_id === a.id);
  const all = triesOf(lines).get(a.id) ?? [];
  const contact = realContacts(lines, (x.calls ?? []).filter((c) => c.applicant_id === a.id)).get(a.id) ?? null;
  const quiet = quietOf(a, contact?.at ?? null, now, all);
  const tries = triesNow(all, quiet);
  const days = daysOf(tries);
  const steps: WarmStep[] = [];

  // 1. can we reach them
  const phone = waNumber(a.phone), email = isEmail(a.email), offWhatsApp = a.outreach_status === 'not_on_whatsapp';
  const reach = email || (!!phone && !offWhatsApp);
  steps.push({ key: 'reach', label: 'Can we reach them?', state: reach ? 'done' : 'todo', left: reach ? null : 'find a way to reach them',
    words: reach ? (phone && !offWhatsApp ? (email ? 'A mobile number and an email' : 'A mobile number') : offWhatsApp && phone ? 'By email or a call: they are not on WhatsApp' : 'An email')
      : phone ? 'Not on WhatsApp and no email: call or text them' : a.phone?.trim() ? 'Their number would not work, and there is no email' : 'No number and no email' });

  // 2. what are we missing: asked in this spell, by a warm-up or from Ask them, is our part done
  const gaps = gapsOf(a);
  const asked = lines.map((l) => ({ l, m: ASKED.exec(readNote(l)?.text ?? '') })).filter((y) => y.m && (!a.last_inbound_at || Date.parse(y.l.created_at) > Date.parse(a.last_inbound_at)))
    .sort((p, q) => Date.parse(q.l.created_at) - Date.parse(p.l.created_at))[0];
  steps.push({ key: 'missing', label: 'What are we missing?', state: !gaps.length ? 'done' : asked ? 'wait' : 'todo', left: gaps.length && !asked ? 'ask for what is missing' : null,
    words: !gaps.length ? 'Nothing: we know what matching needs' : asked ? `Asked on ${shortDate(asked.l.created_at)}, no answer yet` : gapWords(gaps) });

  // 3. have we got anything for them
  const homes = x.stock.homes;
  const sentTo = new Set(x.deals.filter((d) => d.applicant_id === a.id && wasSent(d)).map((d) => d.property_id));
  const unsent = homes.filter((p) => !p.id || !sentTo.has(p.id));
  const offered = homes.length > 0 && unsent.length < homes.length;
  steps.push({ key: 'homes', label: 'Have we got anything for them?', state: !homes.length || offered ? 'done' : 'todo', left: homes.length && !offered ? `tell them about ${homes.length === 1 ? 'the home that fits' : 'the homes that fit'}` : null,
    words: !homes.length ? `Nothing in stock fits${x.stock.inTheWay ? `: ${x.stock.inTheWay}` : ''}`
      : offered ? (unsent.length ? `Sent one that fits, and ${homesWords(unsent.length)} more ${unsent.length === 1 ? 'fits' : 'fit'}` : `${homesWords(homes.length)} that ${homes.length === 1 ? 'fits' : 'fit'}, already sent`)
      : `${homesWords(homes.length)} ${homes.length === 1 ? 'fits' : 'fit'} now` });

  // 4. have we tried enough: tries on different days, then days for them to answer
  const enough = days.length >= need;
  const answerBy = enough ? addDays(Math.max(0, rules.waitDays), new Date(`${days[days.length - 1]}T12:00:00`)) : null;
  const waited = answerBy !== null && today >= answerBy;
  const short = need - days.length;
  steps.push({ key: 'tries', label: 'Have we tried enough?', state: waited ? 'done' : enough ? 'wait' : 'todo',
    left: waited ? null : enough ? `give them until ${shortDay(`${answerBy}T12:00:00`)} to answer` : `${short} more ${short === 1 ? 'try' : 'tries'}`,
    words: !days.length ? `No tries yet: ${need} on different days, then ${rules.waitDays} ${rules.waitDays === 1 ? 'day' : 'days'} to answer`
      : enough ? `Tried ${list(days)}. ${waited ? 'No answer.' : `Give them until ${shortDay(`${answerBy}T12:00:00`)}.`}` : `Tried ${list(days)}, ${days.length} of ${need}` });

  // 5. has their officer been told, only when one sent them
  const officer = fromHousingOfficer(a);
  if (officer) {
    const told = lines.filter((l) => l.kind === 'note' && l.body.startsWith(TOLD) && Date.parse(l.created_at) > Date.parse(quiet.since)).map((l) => l.created_at).sort().pop() ?? null;
    steps.push({ key: 'officer', label: 'Has their officer been told?', state: told ? 'done' : 'todo', left: told ? null : 'tell their officer', words: told ? `Told on ${shortDate(told)}` : 'Not yet: they may have another way to reach them' });
  }

  const left = steps.flatMap((s) => (s.left ? [s.left] : []));
  const standing: Standing = !quiet.heard ? 'never' : !left.length ? 'close' : unsent.length || officer ? 'worth' : 'more';
  const why = standing === 'never' ? STANDINGS.never.words : standing === 'close' ? STANDINGS.close.words
    : standing === 'worth' ? [unsent.length ? `${homesWords(unsent.length)} ${unsent.length === 1 ? 'fits' : 'fit'} now` : null, officer ? 'a housing officer sent them' : null].filter(Boolean).join(', and ').replace(/^./, (c) => c.toUpperCase())
    : STANDINGS.more.words;
  // health is never asked in a warm-up: when that is all that is missing, there is nothing for the details draft to ask
  const drafts: DraftKind[] = [...(quiet.heard ? [] : ['never' as const]), ...(homes.length ? ['home' as const] : []), ...(warmQuestions(a).length ? ['details' as const] : []), 'check'];
  const draft: DraftKind = !quiet.heard ? 'never' : unsent.length ? 'home' : drafts.includes('details') && !asked ? 'details' : 'check';
  return { standing, why, quiet, tries, next: { n: nextTry(tries, today), of: need }, answerBy, steps, left, draft, drafts };
}

// ── Drafts ──────────────────────────────────────────────────────────

export type DraftKind = 'never' | 'home' | 'details' | 'check';
export const DRAFTS: Record<DraftKind, { label: string; /** on their timeline */ note: string }> = {
  never: { label: 'We never answered', note: 'answered them, and asked if they are still looking' },
  home: { label: 'We have a home', note: 'told them about' },
  details: { label: 'We need details', note: 'asked for: ' },
  check: { label: 'Just checking', note: 'asked if they still need a home' },
};

/** The questions a warm-up may ask: what is missing, without the health one (Ask them has it). */
export const warmQuestions = (a: Applicant): AskQuestion[] => (gapsOf(a).length ? questionsFor(a).missing.filter((q) => q.key !== 'health') : []);

/** The message for one case, in the team's words. `homes`: the text of the homes that fit (whatsapp.ts `propertiesText`) and
 *  how many. With no home it can never say there is one: the check message goes instead. */
export function warmUpText(kind: DraftKind, a: Applicant, x: { myName: string | null; homes?: { n: number; text: string } | null; template?: string }): string {
  const questions = kind === 'details' ? warmQuestions(a) : [];
  const as: DraftKind = (kind === 'home' && !(x.homes && x.homes.n > 0)) || (kind === 'details' && !questions.length) ? 'check' : kind;
  const name = x.myName?.trim() ?? '';
  const template = (as === kind ? x.template : undefined) ?? activeSettings().warmUpMessages[as];
  // "this is {my name} from Keel Lettings" with no name saved: "this is Keel Lettings"
  const text = name ? template : template.replace(/\{\s*my[\s_]+name\s*\}\s+(from|at)\s+/gi, '');
  const put = (t: string, key: string, v: string) => t.replace(placeholder(key), () => v);
  const asks = questions.length === 1 ? questions[0].ask : questions.map((q, i) => `${i + 1}. ${q.ask}`).join('\n');
  return signedOff([['first name', a.full_name.trim().split(/\s+/)[0] || 'there'], ['my name', name], ['homes', x.homes?.n === 1 ? 'a home' : homesWords(x.homes?.n ?? 0)], ['properties', x.homes?.text ?? ''], ['questions', asks]]
    .reduce((t, [k, v]) => put(t, k, v), text));
}

/** What a try says on the timeline: what kind of message, never the message or what is in it. */
export function tryWhat(kind: DraftKind, a: Applicant, homes = 0): string {
  if (kind === 'home') return `${DRAFTS.home.note} ${homesWords(Math.max(1, homes))}`;
  if (kind === 'details') return DRAFTS.details.note + warmQuestions(a).map((q) => (/^Universal/.test(q.label) ? q.label : q.label.charAt(0).toLowerCase() + q.label.slice(1))).join(', ');
  return DRAFTS[kind].note;
}

/** The email to the officer who sent them: we cannot reach them, is there another way. The client's first name only. */
export function officerQuietEmail(a: Pick<Applicant, 'full_name' | 'officer_name'>, tries: Try[], myName: string | null): { subject: string; body: string } {
  const name = a.full_name.trim().split(/\s+/)[0] || 'your client';
  const days = daysOf(tries);
  return {
    subject: `Your referral: ${name}`,
    body: [`Hi ${(a.officer_name ?? '').trim().split(/\s+/)[0] || 'there'},`, '',
      `A quick update on ${name}. ${days.length ? `We have tried to reach them (${list(days)}) and have not heard back.` : 'We have not been able to reach them.'}`, '',
      'Do they still need a home? If so, is there another number or email we could try?', '', 'Kind regards,', ...signature(myName)].join('\n'),
  };
}

// ── Closing ─────────────────────────────────────────────────────────

/** Reasons (closeReferral.ts) that need none of the steps: they told us, or there is nobody to warm up. */
export const NO_STEPS: ReadonlySet<string> = new Set(['Found somewhere else', 'The council placed them', 'A duplicate of another client', 'Already referred to us', 'Changed their mind']);

/** Whether closing for this reason is fine now, or what is still to do first. It can always be closed anyway, with a reason. */
export function closeCheck(w: Pick<WarmUp, 'standing' | 'left'>, reason: string | null): { ok: boolean; left: string[] } {
  if (reason && NO_STEPS.has(reason)) return { ok: true, left: [] };
  const left = w.standing === 'never' ? ['answer them', ...w.left] : w.left;
  return { ok: !left.length, left };
}

/** The extra line on their timeline when they are closed before the steps are done. */
export const closedEarly = (left: string[]) => `Closed without a full warm-up. Still to do: ${left.join(', ')}`;

/** Homeless tonight or in temporary accommodation: asked once more before closing. */
export const sureAbout = (a: Pick<Applicant, 'urgency' | 'housing_situation'>): string | null => {
  const now = outOfAreaOf(a);
  return now === 'temporary accommodation' ? 'in temporary accommodation' : now;
};
