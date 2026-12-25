// Clients who look like the same person entered twice: the same phone or email (almost certainly the same
// person), or the same name (likely, but two people can share a name, so it is shown as a question).

import type { Applicant } from './types';
import { toE164 } from './format';
import { STAGE_ORDER } from './progress';

export interface DuplicateGroup {
  key: string;
  clients: Applicant[];
  /** "same phone", "same email", "same name", "similar name, same date of birth" */
  reasons: string[];
  /** Phone or email match: almost certainly the same person. */
  sure: boolean;
  /** The record to keep: furthest along, then the one with more filled in, then the oldest. */
  keep: Applicant;
}

const phoneKey = (p: string | null) => (p ? toE164(p) ?? p.replace(/\D/g, '') : '') || null;
const emailKey = (e: string | null) => e?.trim().toLowerCase() || null;
const nameKey = (n: string) => n.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ') || null;
const stageRank = (a: Applicant) => (a.stage === 'lost' ? -1 : STAGE_ORDER.indexOf(a.stage));
const filled = (a: Applicant) => Object.values(a).filter((v) => v !== null && v !== '' && v !== undefined).length;

/** More clients than this on one phone, email or name means a shared contact (or a common name), not a duplicate. */
export const MAX_SHARED = 3;

/** The record to keep out of a group of duplicates. */
export function keeperOf(clients: Applicant[]): Applicant {
  return [...clients].sort((a, b) => stageRank(b) - stageRank(a) || filled(b) - filled(a) || a.created_at.localeCompare(b.created_at))[0];
}

/** Two clients, in the order the database keeps a pair (0052): the smaller id first. */
export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** How many letters apart two short texts are, giving up past `max`. */
function lettersApart(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...row) > max) return max + 1;
    prev = row;
  }
  return prev[b.length];
}
/** "Anna Example" and "Ana Exampel", or one name with a middle name more. */
export function similarNames(a: string, b: string): boolean {
  const x = nameKey(a), y = nameKey(b);
  if (!x || !y) return false;
  const xs = x.split(' '), ys = y.split(' ');
  const [few, many] = xs.length <= ys.length ? [xs, ys] : [ys, xs];
  return lettersApart(x, y, 2) <= 2 || (few.length > 1 && few.every((w) => many.includes(w)));
}

export const NAME_AND_BIRTH = 'similar name, same date of birth';

/** Groups of clients who look like the same person, the surest first. `different`: pairs someone has said are not the
 *  same person (pairKey), which never bring two records together. */
export function duplicateGroups(applicants: Applicant[], different: ReadonlySet<string> = new Set()): DuplicateGroup[] {
  // the clients behind each phone, email, name and date of birth
  const by = new Map<string, Applicant[]>();
  const file = (k: string, a: Applicant) => { const l = by.get(k); if (l) l.push(a); else by.set(k, [a]); };
  for (const a of applicants) {
    const p = phoneKey(a.phone); if (p && p.length >= 10) file(`p:${p}`, a);
    const e = emailKey(a.email); if (e) file(`e:${e}`, a);
    const n = nameKey(a.full_name); if (n && n.includes(' ')) file(`n:${n}`, a);
    if (a.date_of_birth) file(`b:${a.date_of_birth}`, a);
  }
  // which pairs match, and how
  const why = new Map<string, Set<string>>();
  const parent = new Map<string, string>();
  const find = (x: string): string => { const p = parent.get(x) ?? x; if (p === x) return x; const r = find(p); parent.set(x, r); return r; };
  const REASON: Record<string, string> = { p: 'same phone', e: 'same email', n: 'same name', b: NAME_AND_BIRTH };
  for (const [k, list] of by) {
    // a phone or email on more than a few clients is a shared one (a support worker's, an office line), not one person
    if (list.length < 2 || (k[0] !== 'b' && list.length > MAX_SHARED)) continue;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const [x, y] = [list[i], list[j]];
      const pair = pairKey(x.id, y.id);
      if (different.has(pair) || (k[0] === 'b' && !similarNames(x.full_name, y.full_name))) continue;
      const rs = why.get(pair); if (rs) rs.add(REASON[k[0]]); else why.set(pair, new Set([REASON[k[0]]]));
      const rx = find(x.id), ry = find(y.id); if (rx !== ry) parent.set(rx, ry);
    }
  }
  const matched = new Set([...why.keys()].flatMap((p) => p.split('|')));
  const groups = new Map<string, Applicant[]>();
  for (const a of applicants) if (matched.has(a.id)) {
    const r = find(a.id);
    groups.set(r, [...(groups.get(r) ?? []), a]);
  }
  const out: DuplicateGroup[] = [];
  for (const [root, all] of groups) {
    // never two people someone has said are different in one group, even when a third record matches both
    const keep = keeperOf(all);
    const clients = [keep];
    for (const c of all) if (c.id !== keep.id && clients.every((o) => !different.has(pairKey(o.id, c.id)))) clients.push(c);
    if (clients.length < 2) continue;
    const ids = new Set(clients.map((c) => c.id));
    const reasons = new Set<string>();
    for (const [pair, rs] of why) { const [x, y] = pair.split('|'); if (ids.has(x) && ids.has(y)) rs.forEach((r) => reasons.add(r)); }
    if (!reasons.size) continue;
    // "same name" says more than "similar name"
    if (reasons.has('same name') && reasons.has(NAME_AND_BIRTH)) { reasons.delete(NAME_AND_BIRTH); reasons.add('same date of birth'); }
    const list = [...reasons].sort((x, y) => Number(/name/.test(x)) - Number(/name/.test(y)) || x.localeCompare(y));
    out.push({ key: root, clients, reasons: list, sure: list.some((r) => r === 'same phone' || r === 'same email'), keep });
  }
  return out.sort((a, b) => Number(b.sure) - Number(a.sure) || a.keep.full_name.localeCompare(b.keep.full_name));
}

// ── "Not the same person" ──────────────────────────────────────────
// Kept in the database for everyone since 0052. Before that each browser remembered its own, as groups of ids: those
// are carried across once (useNotDuplicates), and still used by themselves while the database lacks the table.

const KEY = 'keel.notDuplicates.v1';
export const groupId = (g: Pick<DuplicateGroup, 'clients'>) => g.clients.map((c) => c.id).sort().join('|');

/** Every pair in a group: "Not the same person" on three records says it of each two. */
export function pairsOf(ids: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (ids[i] !== ids[j]) out.push(pairKey(ids[i], ids[j]));
  return out;
}

/** Pairs this browser remembers as different people. */
export function rememberedHere(): Set<string> {
  try { return new Set((JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]).flatMap((g) => pairsOf(g.split('|')))); } catch { return new Set(); }
}
export function rememberHere(ids: string[]) {
  try { localStorage.setItem(KEY, JSON.stringify([...(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]), [...ids].sort().join('|')])); } catch { /* private window: it simply shows again */ }
}
export function forgetHere() { try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } }
