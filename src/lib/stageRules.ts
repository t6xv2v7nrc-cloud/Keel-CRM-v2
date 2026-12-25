// The rules for moving a client between stages (December 2026, PIPE-1 and PIPE-2). Forward is free; moving back needs a
// reason; Lost needs one from the list; out of Lost is a reopening. The reason lives on the timeline line, which is also
// where it is read back from: no database column, so clients closed before this simply read "No reason recorded". Pure.

import type { ApplicantStage } from '../types/extraction';
import { APPLICANT_STAGES } from '../types/extraction';
import type { Activity, Applicant } from './types';
import { readCloseLine } from './closeReferral';
import { stillToHouse } from './search';

export type MoveKind = 'same' | 'forward' | 'back' | 'lost' | 'reopen';
const at = (s: ApplicantStage) => APPLICANT_STAGES.indexOf(s);

export function moveKind(from: ApplicantStage, to: ApplicantStage): MoveKind {
  if (from === to) return 'same';
  if (to === 'lost') return 'lost';
  if (from === 'lost') return 'reopen';
  return at(to) < at(from) ? 'back' : 'forward';
}
export const needsReason = (from: ApplicantStage, to: ApplicantStage) => ['back', 'lost'].includes(moveKind(from, to));

export const BACK_REASONS = ['Set by mistake', 'The viewing was cancelled', 'The offer fell through', 'They need to start again', 'Other'] as const;

/** The line on the timeline. Refuses a move back, or to Lost, that does not say why. */
export function moveLine(from: ApplicantStage, to: ApplicantStage, why = ''): string {
  const reason = why.trim().replace(/\s+/g, ' ');
  if (needsReason(from, to) && !reason) throw new Error(to === 'lost' ? 'Say why they are lost first' : 'Say why they are moving back first');
  if (moveKind(from, to) === 'reopen') return `Reopened: back to ${to}${reason ? ` (${reason})` : ''}`;
  return `Stage ${from} → ${to}${reason ? `: ${reason}` : ''}`;
}

// ── Why clients were lost ──────────────────────────────────────────

export type LostGroup = 'elsewhere' | 'quiet' | 'cannot' | 'changed' | 'duplicate' | 'other' | 'none';
export const LOST_GROUPS: ReadonlyArray<{ key: LostGroup; label: string }> = [
  { key: 'elsewhere', label: 'Found somewhere else' }, { key: 'quiet', label: 'Stopped replying' }, { key: 'cannot', label: 'Keel cannot help' },
  { key: 'changed', label: 'Changed their mind' }, { key: 'duplicate', label: 'A duplicate' }, { key: 'other', label: 'Other' }, { key: 'none', label: 'No reason recorded' },
];

export interface LostWhy { group: LostGroup; words: string | null; at: string; by: string | null }

const LOST_LINE = /→ lost\b|^Moved to Lost\b|^Referral rejected\b/i;
export const isLostLine = (body: string) => LOST_LINE.test(body);

/** The group and the words of one line that moved someone to Lost. Null for any other line. */
export function lostFrom(body: string): Pick<LostWhy, 'group' | 'words'> | null {
  if (!isLostLine(body)) return null;
  const read = readCloseLine(body);
  const said = (read?.reason ?? (/→ lost(?:\s*\((.+)\)|:\s*(.+))\s*$/is.exec(body)?.slice(1).find(Boolean)) ?? '').trim();
  const w = said.toLowerCase();
  const words = said.charAt(0).toUpperCase() + said.slice(1);
  if (!w || w === 'no reason given') return { group: read?.kind === 'rejected' ? 'cannot' : 'none', words: null };
  if (/\b(?:duplicate|entered twice|already referred)\b/.test(w)) return { group: 'duplicate', words };
  if (read?.kind === 'rejected') return { group: 'cannot', words };
  if (/elsewhere|somewhere else|council placed|placed them|own place|another agent|found (?:a|an) /.test(w)) return { group: 'elsewhere', words };
  if (/stopped replying|went cold|no reply|not replying|outreach|unreachable|not answering|went quiet/.test(w)) return { group: 'quiet', words };
  if (/changed (?:their|his|her) mind|staying (?:put|where)|no longer (?:looking|interested|wants?)|not interested/.test(w)) return { group: 'changed', words };
  if (/cannot help|can't help|outside the areas|nothing we have|not eligible|above what they are paid|supported housing/.test(w)) return { group: 'cannot', words };
  return { group: 'other', words };
}

/** Why each lost client was lost, from their newest move to Lost. Those with no line read "No reason recorded". */
export function lostReasons(applicants: Applicant[], lines: Array<Pick<Activity, 'entity_id' | 'body' | 'created_at' | 'actor'>>): Map<string, LostWhy> {
  const newest = new Map<string, (typeof lines)[number]>();
  for (const l of lines) {
    if (!isLostLine(l.body)) continue;
    const had = newest.get(l.entity_id);
    if (!had || l.created_at > had.created_at) newest.set(l.entity_id, l);
  }
  const out = new Map<string, LostWhy>();
  for (const a of applicants) {
    if (a.stage !== 'lost') continue;
    const l = newest.get(a.id);
    const why = l ? lostFrom(l.body) : null;
    out.set(a.id, { group: why?.group ?? 'none', words: why?.words ?? null, at: l?.created_at ?? a.stage_changed_at ?? a.updated_at, by: l?.actor ?? null });
  }
  return out;
}

export const lostCounts = (why: Iterable<LostWhy>): Array<{ key: LostGroup; label: string; n: number }> => {
  const n = new Map<LostGroup, number>();
  for (const w of why) n.set(w.group, (n.get(w.group) ?? 0) + 1);
  return LOST_GROUPS.map((g) => ({ ...g, n: n.get(g.key) ?? 0 })).filter((g) => g.n > 0);
};

// ── How long at this stage, and on ice with no date ────────────────

const DAY = 86_400_000;
export const daysAtStage = (a: Pick<Applicant, 'stage_changed_at' | 'created_at'>, now = new Date()) =>
  Math.max(0, Math.floor((now.getTime() - Date.parse(a.stage_changed_at ?? a.created_at)) / DAY));
export const stageAgeWords = (a: Pick<Applicant, 'stage_changed_at' | 'created_at'>, now = new Date()) => {
  const n = daysAtStage(a, now);
  return n === 0 ? 'since today' : `${n} ${n === 1 ? 'day' : 'days'} here`;
};

/** On ice with no return date for longer than the review time: someone should look at them. 0 switches it off. */
export function iceToReview(applicants: Applicant[], days: number, now = new Date()): Applicant[] {
  if (!days) return [];
  return applicants.filter((a) => stillToHouse(a) && a.iced_at && !a.iced_until && now.getTime() - Date.parse(a.iced_at) >= days * DAY);
}
