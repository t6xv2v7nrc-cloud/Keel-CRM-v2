// A new client's first two facts (December 2026, BIN-3 and TEAM-1): where they came from, and who looks after them. Pure.
//
// `applicants.source` is free text in the database and older clients hold whatever was typed, so an unknown one is shown
// as it is and grouped as "Something else". "officer" also marks a housing officer's referral (money.ts, tiering.ts).

import type { Applicant } from './types';
import type { Extraction } from '../types/extraction';
import { isActive } from './search';

export type SourceKey = 'website' | 'officer' | 'whatsapp' | 'email' | 'phone' | 'screenshot' | 'pasted' | 'partner';
export const SOURCES: ReadonlyArray<{ key: SourceKey; label: string }> = [
  { key: 'website', label: 'Website form' }, { key: 'officer', label: 'Housing officer' }, { key: 'whatsapp', label: 'WhatsApp' }, { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Phone' }, { key: 'screenshot', label: 'Screenshot' }, { key: 'pasted', label: 'Pasted words' }, { key: 'partner', label: 'Agent or partner' },
];
const known = (s: string | null | undefined): SourceKey | null => SOURCES.find((x) => x.key === (s ?? '').trim().toLowerCase())?.key ?? null;

/** In words, for one client: "Website form", or what was typed before there was a list. */
export const sourceWords = (s: string | null | undefined): string => SOURCES.find((x) => x.key === known(s))?.label ?? (s?.trim() || 'Not recorded');
/** For counting: one of the list, "other" for older free text, null when nothing is recorded. */
export const sourceGroup = (s: string | null | undefined): SourceKey | 'other' | null => known(s) ?? (s?.trim() ? 'other' : null);

/** Where a Bin item came from: the officer who sent them wins, then how it arrived, then what the words say. */
export function sourceOf(ex: Pick<Extraction, 'doc_type' | 'transcription' | 'applicant'>, hint: string | null | undefined, picture: boolean): SourceKey {
  const h = (hint ?? '').toLowerCase();
  const a = ex.applicant;
  if (a?.officer_name?.trim() || a?.officer_email?.trim() || a?.officer_phone?.trim()) return 'officer';
  if (/^website|\bweb ?site enquiry\b/.test(h)) return 'website';
  if (/^outlook|\be-?mails?\b/.test(h)) return 'email';
  if (/whats ?app/.test(h) || /whats ?app/i.test((ex.transcription ?? '').slice(0, 4000))) return 'whatsapp';
  if (/\b(?:call|phone)\b/.test(h)) return 'phone';
  return picture ? 'screenshot' : 'pasted';
}

// ── Who looks after them ───────────────────────────────────────────

export type AssignRule = 'owner' | 'confirmer' | 'fewest' | 'nobody';
export const ASSIGN_WORDS: Record<AssignRule, string> = {
  owner: 'Always the owner', confirmer: 'Whoever confirms them', fewest: 'Whoever has the fewest active clients', nobody: 'Nobody, until someone picks them up',
};

/** Who a new client goes to. `team`: the people who may change clients. Someone looks after a client; everyone still sees them. */
export function assigneeFor(rule: AssignRule, x: { ownerId: string | null; meId: string | null; team: string[]; applicants: Applicant[] }): string | null {
  if (rule === 'nobody') return null;
  if (rule === 'confirmer') return x.meId;
  if (rule === 'fewest' && x.team.length > 1) {
    const load = new Map(x.team.map((id) => [id, 0]));
    for (const a of x.applicants) if (a.assigned_to && load.has(a.assigned_to) && isActive(a)) load.set(a.assigned_to, load.get(a.assigned_to)! + 1);
    return [...load].sort((p, q) => p[1] - q[1] || p[0].localeCompare(q[0]))[0][0];
  }
  return x.ownerId ?? x.meId;
}
