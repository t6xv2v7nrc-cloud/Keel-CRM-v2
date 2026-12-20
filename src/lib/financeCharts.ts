// The pictures on Finances (December 2026, "some data visuals for finance"): Keel's money by month, the road from a
// viewing to money in the bank, who owes Keel, and who gets what of the money signed up since 6 April.
//
// Keel's part is what Keel keeps after a partner's share (`keelPartOf` in placements.ts); one with no share recorded
// counts whole, as the figures at the top of Finances do. Pure: no React, no Supabase; scripts/test-finances.ts checks it.

import type { Receivable } from './types';
import { todayIso } from './calls';
import { monthName } from './format';
import { awaitingSignUp, isOpen, overdueDays } from './money';
import type { Potential } from './money';
import type { KeelPart } from './placements';

const pence = (n: number) => Math.round(n * 100) / 100;
const monthOf = (iso: string) => iso.slice(0, 7);
function shiftMonth(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** The start of the UK tax year that today falls in (6 April). */
export function taxYearStart(today = todayIso()): string {
  const [y, m, d] = today.split('-').map(Number);
  return `${m > 4 || (m === 4 && d >= 6) ? y : y - 1}-04-06`;
}

const keelOf = (r: Receivable, partOf: (r: Receivable) => KeelPart) => partOf(r).keel ?? r.amount ?? 0;

// ── Keel's money by month ───────────────────────────────────────────

export interface MonthColumn {
  month: string;
  label: string;
  current: boolean;
  future: boolean;
  /** Keel's part: paid in that month */
  cameIn: number;
  /** Keel's part: fell due that month and is now late */
  late: number;
  /** Keel's part: falls due that month, not late yet */
  due: number;
  /** the same three in full, before any partner's share */
  all: { cameIn: number; late: number; due: number };
}

export interface MonthChart {
  months: MonthColumn[];
  /** late money that fell due before the first month shown */
  lateBefore: number;
  /** owed money with no due date yet (waiting for the first month's rent) */
  undated: number;
}

/** Paid by the month it came in; owed by the month it falls due, late or not yet; from `back` months ago to `ahead`. */
export function keelByMonth(list: Receivable[], partOf: (r: Receivable) => KeelPart, today = todayIso(), back = 5, ahead = 3): MonthChart {
  const now = monthOf(today);
  const keys = Array.from({ length: back + ahead + 1 }, (_, i) => shiftMonth(now, i - back));
  const rows = new Map<string, MonthColumn>(keys.map((m) => [m, {
    month: m, label: monthName(m, true), current: m === now, future: m > now, cameIn: 0, late: 0, due: 0, all: { cameIn: 0, late: 0, due: 0 },
  }]));
  let lateBefore = 0;
  let undated = 0;
  for (const r of list) {
    const amount = r.amount ?? 0;
    const keel = keelOf(r, partOf);
    if (r.status === 'paid') {
      const row = r.paid_on ? rows.get(monthOf(r.paid_on)) : undefined;
      if (row) { row.cameIn += keel; row.all.cameIn += amount; }
      continue;
    }
    if (!isOpen(r) || awaitingSignUp(r, today)) continue;
    if (!r.due_on) { undated += keel; continue; }
    const late = overdueDays(r, today) !== null;
    const row = rows.get(monthOf(r.due_on));
    if (!row) { if (late && monthOf(r.due_on) < keys[0]) lateBefore += keel; continue; }
    if (late) { row.late += keel; row.all.late += amount; } else { row.due += keel; row.all.due += amount; }
  }
  const months = keys.map((k) => {
    const m = rows.get(k)!;
    return { ...m, cameIn: pence(m.cameIn), late: pence(m.late), due: pence(m.due),
      all: { cameIn: pence(m.all.cameIn), late: pence(m.all.late), due: pence(m.all.due) } };
  });
  return { months, lateBefore: pence(lateBefore), undated: pence(undated) };
}

// ── From a viewing to money in the bank ─────────────────────────────

export type StageKey = 'viewing' | 'offer' | 'owed' | 'came_in';
export interface MoneyStage {
  key: StageKey;
  label: string;
  /** Keel's part, in pounds */
  amount: number;
  /** clients (viewings and offers) or fees and incentives (owed, came in) */
  count: number;
  /** ones whose fee is not known yet */
  unknown: number;
}

/** The ghost total laid out as a road: viewings, offers (with those waiting to sign), owed, and what came in since
 *  6 April, each in Keel's part. */
export function moneyStages(list: Receivable[], pots: Potential[], partOf: (r: Receivable) => KeelPart, today = todayIso()): MoneyStage[] {
  const stage = (key: StageKey, label: string): MoneyStage => ({ key, label, amount: 0, count: 0, unknown: 0 });
  const viewing = stage('viewing', 'At a viewing');
  const offer = stage('offer', 'On an offer');
  const owed = stage('owed', 'Owed now');
  const cameIn = stage('came_in', 'Came in since 6 April');
  for (const p of pots) {
    const s = p.deal.status === 'offered' || p.deal.status === 'accepted' ? offer : p.deal.status === 'viewing' || p.deal.status === 'viewed' ? viewing : null;
    if (!s) continue;
    s.count += 1;
    if (p.amount == null) s.unknown += 1; else s.amount += p.amount;
  }
  const from = taxYearStart(today);
  for (const r of list) {
    if (r.status === 'paid') {
      if (r.paid_on && r.paid_on >= from && r.paid_on <= today) { cameIn.count += 1; cameIn.amount += keelOf(r, partOf); }
      continue;
    }
    if (!isOpen(r)) continue;
    const s = awaitingSignUp(r, today) ? offer : owed;
    s.count += 1;
    if (r.amount == null) s.unknown += 1; else s.amount += keelOf(r, partOf);
  }
  return [viewing, offer, owed, cameIn].map((s) => ({ ...s, amount: pence(s.amount) }));
}

// ── Who owes Keel ───────────────────────────────────────────────────

export interface PayerOwed { payer: string; late: number; onTime: number; total: number; count: number; others?: number }

/** Owed now (signed up, not paid) by who pays, in full, most first; past `top` they fold into one "Others" row. */
export function owedByPayer(list: Receivable[], today = todayIso(), top = 5): PayerOwed[] {
  const by = new Map<string, PayerOwed>();
  for (const r of list) {
    if (!isOpen(r) || awaitingSignUp(r, today) || !r.amount) continue;
    const name = r.payer?.trim() || 'Not named';
    const row = by.get(name) ?? { payer: name, late: 0, onTime: 0, total: 0, count: 0 };
    if (overdueDays(r, today) !== null) row.late += r.amount; else row.onTime += r.amount;
    row.total += r.amount;
    row.count += 1;
    by.set(name, row);
  }
  const rows = [...by.values()].sort((a, b) => b.total - a.total || a.payer.localeCompare(b.payer));
  if (rows.length <= top) return rows;
  const kept = rows.slice(0, top - 1);
  const rest = rows.slice(top - 1);
  const others: PayerOwed = { payer: `${rest.length} others`, late: 0, onTime: 0, total: 0, count: 0, others: rest.length };
  for (const r of rest) { others.late += r.late; others.onTime += r.onTime; others.total += r.total; others.count += r.count; }
  return [...kept, others];
}

// ── Who gets what ───────────────────────────────────────────────────

export interface SplitPart { key: string; name: string; amount: number; kind: 'keel' | 'partner' | 'others' | 'unknown' }
export interface SplitChart { parts: SplitPart[]; total: number; from: string }

/** Everything signed up since 6 April (paid or not), split between Keel, its partners and money whose split is not
 *  recorded yet. The `top` partners by amount are named; the rest are one part. */
export function splitSince(list: Receivable[], partOf: (r: Receivable) => KeelPart, today = todayIso(), top = 3): SplitChart {
  const from = taxYearStart(today);
  let keel = 0;
  let unknown = 0;
  const partners = new Map<string, number>();
  for (const r of list) {
    if (r.status === 'declined' || !r.amount || !r.sign_up_on || r.sign_up_on < from || r.sign_up_on > today) continue;
    const part = partOf(r);
    if (part.keel === null) { unknown += r.amount; continue; }
    keel += part.keel;
    let given = part.keel;
    for (const p of part.partners) {
      if (p.amount === null) continue;
      partners.set(p.partner, (partners.get(p.partner) ?? 0) + p.amount);
      given += p.amount;
    }
    // shares that do not add up to the whole: the rest is not recorded yet
    if (r.amount - given > 0.5) unknown += r.amount - given;
  }
  const ranked = [...partners.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const named = ranked.length <= top + 1 ? ranked : ranked.slice(0, top);
  const rest = ranked.slice(named.length);
  const all: SplitPart[] = [
    { key: 'keel', name: 'Keel', amount: pence(keel), kind: 'keel' },
    ...named.map(([name, amount]): SplitPart => ({ key: `partner:${name}`, name, amount: pence(amount), kind: 'partner' })),
    ...(rest.length ? [{ key: 'others', name: `${rest.length} other partners`, amount: pence(rest.reduce((s, [, a]) => s + a, 0)), kind: 'others' as const }] : []),
    ...(unknown > 0.5 ? [{ key: 'unknown', name: 'Split not recorded', amount: pence(unknown), kind: 'unknown' as const }] : []),
  ];
  const parts = all.filter((p) => p.amount > 0);
  return { parts, total: pence(parts.reduce((s, p) => s + p.amount, 0)), from };
}
