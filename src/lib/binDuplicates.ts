// The same person twice in the Bin, or already a client (December 2026). The website sends a form again when Send is
// pressed twice, and its referrals arrive without being checked against the client list, so Keel checks them here, as
// they are looked at. Pure, so scripts/test-bin.ts can check it.

import type { Applicant } from './types';
import type { Extraction } from '../types/extraction';
import type { MatchCandidate, MatchResult } from './matching';
import { toE164 } from './format';
import { cleanEmail, isEmail } from './email';
import { MAX_SHARED } from './duplicates';

export interface BinLike { id: string; created_at: string; raw_text: string | null; extraction: Extraction | null; matches: MatchResult | null }

const phoneKey = (p?: string | null) => { const d = p ? (toE164(p) ?? p.replace(/\D/g, '')) : ''; return d.length >= 10 ? d : null; };
const emailKey = (e?: string | null) => { const c = cleanEmail(e); return isEmail(c) ? c : null; };
const words = (n?: string | null) => (n ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1).sort();
const nameKey = (n?: string | null) => { const w = words(n); return w.length > 1 ? w.join(' ') : null; };
const textKey = (t?: string | null) => { const s = (t ?? '').toLowerCase().replace(/\s+/g, ' ').trim(); return s.length > 20 ? s : null; };
/** Two names that could be one person: a word in common, or one of them not given. */
const namesAgree = (a?: string | null, b?: string | null) => { const x = words(a), y = words(b); return !x.length || !y.length || x.some((w) => y.includes(w)); };

/** Whether a match says it is the same person, rather than someone who may be: the same phone or email, and no other name. */
export const isSureMatch = (m: Pick<MatchCandidate, 'reason'>): boolean => /^(?:phone|email)/.test(m.reason) && !/different name/.test(m.reason);
/** A match worth a look before a new client is made. A loosely similar name is not. */
export const isLikelyMatch = (m: MatchCandidate): boolean => isSureMatch(m) || /different name/.test(m.reason) || m.score >= 0.8;

/** Clients already in Keel who are this person, by phone, email or full name, added to what was found when it arrived. */
export function clientMatches(ex: Extraction | null, clients: Applicant[], found: MatchResult | null): MatchResult {
  const a = ex?.applicant;
  const out: MatchCandidate[] = [];
  if (a) {
    const p = phoneKey(a.phone), e = emailKey(a.email), n = nameKey(a.full_name);
    const samePhone = p ? clients.filter((c) => phoneKey(c.phone) === p) : [];
    const sameEmail = e ? clients.filter((c) => emailKey(c.email) === e) : [];
    for (const [list, how] of [[samePhone, 'phone match'], [sameEmail, 'email match']] as const) {
      const shared = list.length > MAX_SHARED;
      for (const c of list) {
        if (out.some((m) => m.id === c.id)) continue;
        const agree = !shared && namesAgree(a.full_name, c.full_name);
        out.push({ id: c.id, label: c.full_name, sub: [c.council ?? c.referring_borough, c.stage].filter(Boolean).join(', '), score: agree ? 0.97 : 0.5, reason: agree ? how : `${how}, different name` });
      }
    }
    if (n) for (const c of clients) if (nameKey(c.full_name) === n && !out.some((m) => m.id === c.id)) {
      out.push({ id: c.id, label: c.full_name, sub: [c.council ?? c.referring_borough, c.stage].filter(Boolean).join(', '), score: 0.85, reason: 'name 1.00' });
    }
  }
  const here = new Set(clients.map((c) => c.id));
  // what was found when it arrived, less anyone merged or erased since
  for (const m of found?.applicant ?? []) if (!out.some((x) => x.id === m.id) && (!clients.length || here.has(m.id))) out.push(m);
  return { applicant: out.sort((x, y) => Number(isSureMatch(y)) - Number(isSureMatch(x)) || y.score - x.score).slice(0, 4), property: found?.property ?? [] };
}

export interface BinTwin {
  /** The other item, which came first (for a repeat) or after (for the first of them). */
  otherId: string; otherAt: string;
  /** This one came second: it waits for the first. */
  repeat: boolean;
  /** The very same words: nothing is lost by discarding one. */
  same: boolean;
  why: 'phone' | 'email' | 'name';
}

/** Items waiting in the Bin from the same person, each pointing at the other. */
export function binTwins(items: BinLike[]): Map<string, BinTwin> {
  const out = new Map<string, BinTwin>();
  const byAge = [...items].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  byAge.forEach((late, i) => {
    const x = late.extraction?.applicant;
    if (!x) return;
    for (const early of byAge.slice(0, i)) {
      const y = early.extraction?.applicant;
      if (!y || out.get(early.id)?.repeat) continue;
      const same = !!textKey(late.raw_text) && textKey(late.raw_text) === textKey(early.raw_text);
      const agree = namesAgree(x.full_name, y.full_name);
      const why = agree && phoneKey(x.phone) && phoneKey(x.phone) === phoneKey(y.phone) ? 'phone' as const
        : agree && emailKey(x.email) && emailKey(x.email) === emailKey(y.email) ? 'email' as const
          : nameKey(x.full_name) && nameKey(x.full_name) === nameKey(y.full_name) ? 'name' as const : null;
      if (!why && !same) continue;
      out.set(late.id, { otherId: early.id, otherAt: early.created_at, repeat: true, same, why: why ?? 'name' });
      if (!out.has(early.id)) out.set(early.id, { otherId: late.id, otherAt: late.created_at, repeat: false, same, why: why ?? 'name' });
      return;
    }
  });
  return out;
}

/** Why Confirm all leaves an item for someone to look at, in words, or null when it can go. */
export function holdBack(input: { twin: BinTwin | undefined; matches: MatchResult | null; target: string; chosen: boolean; needsAge: boolean; needsName: boolean }): string | null {
  const { twin, matches, target, chosen, needsAge, needsName } = input;
  if (twin?.repeat) return twin.same ? 'sent twice: the other one is confirmed instead' : 'the same person as another one here';
  if (target === 'note_only') return null;
  if (needsName) return 'no name yet';
  // a second record for someone sure to be here already is only ever made on its own card, where Keel asks
  if (target === 'create' && matches?.applicant.some(isSureMatch)) return 'already a client: open it to add it to them';
  // someone picked it themselves: that is the answer
  if (!chosen) {
    if (target === 'create' && matches?.applicant.some(isLikelyMatch)) return 'may already be a client';
    const m = matches?.applicant.find((c) => c.id === target);
    if (target !== 'create' && m && !isSureMatch(m)) return 'may already be a client';
  }
  return needsAge ? 'needs their age' : null;
}
