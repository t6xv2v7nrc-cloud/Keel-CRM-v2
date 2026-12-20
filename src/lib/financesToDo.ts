// Finances, December 2026 rework: the page leads with what Keel actually makes and what to do next.
//
// `financeTasks` is the "Do next" list: invoices to raise, money past its due date to chase, claims to submit, a first
// month's rent to check, and recent placements whose sign-up details are missing. Older placements still missing
// details are one line that opens the Placements tab, so the list stays short.
// `keelMoney` adds up what came in, what is owed and what is coming, with Keel's own part of each (an incentive split
// with a partner counts Keel's share; one with no share set counts whole, as Keel invoiced it).

import type { Receivable } from './types';
import { todayIso } from './calls';
import { awaitingSignUp, firstRentLate, isOpen, moneyStep, overdueDays } from './money';
import type { MoneyStep } from './money';
import { placementToDo } from './placements';
import type { KeelPart, PlacementView } from './placements';

const dayNumber = (iso: string) => Math.round(new Date(`${iso.slice(0, 10)}T12:00:00`).getTime() / 86_400_000);

/** How recent a move-in must be for its missing sign-up details to be on the list by themselves. */
export const RECENT_PLACEMENT_DAYS = 60;

export interface FinanceTask {
  key: string;
  kind: Exclude<MoneyStep, 'sign_up' | 'wait' | 'done'> | 'sign_up_details' | 'older_placements';
  late: boolean;
  /** days past due (chase, invoice), or days the first rent is late */
  days: number | null;
  r: Receivable | null;
  view: PlacementView | null;
  /** older placements still missing details */
  count?: number;
  applicantId: string | null;
}

/** What needs doing on Finances, most pressing first: late money (longest late first), invoices to raise, claims to
 *  submit, first rents to check, then sign-ups to finish. */
export function financeTasks(
  receivables: Receivable[], views: PlacementView[], partnerInvoices: (r: Receivable) => boolean, opts: { full?: boolean; today?: string } = {},
): FinanceTask[] {
  const today = opts.today ?? todayIso();
  const out: FinanceTask[] = [];
  for (const r of receivables) {
    if (!isOpen(r) || awaitingSignUp(r, today)) continue;
    const step = moneyStep(r, partnerInvoices(r), today);
    const late = overdueDays(r, today);
    if (step === 'invoice' || step === 'chase' || step === 'claim') {
      out.push({ key: `${step}:${r.id}`, kind: step, late: late !== null, days: late, r, view: null, applicantId: r.applicant_id });
    } else if (step === 'first_rent') {
      const rentLate = firstRentLate(r, today);
      if (rentLate !== null) out.push({ key: `first_rent:${r.id}`, kind: 'first_rent', late: true, days: rentLate, r, view: null, applicantId: r.applicant_id });
    }
  }
  if (opts.full !== false) {
    let older = 0;
    for (const v of views) {
      if (!placementToDo(v).length) continue;
      const movedIn = v.deal.move_in_on ?? v.deal.updated_at;
      if (dayNumber(today) - dayNumber(movedIn) <= RECENT_PLACEMENT_DAYS) {
        out.push({ key: `sign_up:${v.deal.id}`, kind: 'sign_up_details', late: v.flags.some((f) => f.tone === 'red'), days: null, r: null, view: v, applicantId: v.deal.applicant_id });
      } else older += 1;
    }
    if (older) out.push({ key: 'older_placements', kind: 'older_placements', late: false, days: null, r: null, view: null, count: older, applicantId: null });
  }
  const rank: Record<FinanceTask['kind'], number> = { chase: 0, invoice: 1, claim: 2, first_rent: 3, sign_up_details: 4, older_placements: 5 };
  return out.sort((a, b) => Number(b.late) - Number(a.late) || (a.late && b.late ? (b.days ?? 0) - (a.days ?? 0) : 0) || rank[a.kind] - rank[b.kind]
    || (a.r?.due_on ?? '').localeCompare(b.r?.due_on ?? ''));
}

export interface KeelMoney {
  /** owed now (signed up, not paid): the amounts to chase, and Keel's part of them */
  owed: number; owedKeel: number; overdue: number;
  /** offers waiting for sign up (recorded on Finances) */
  signing: number;
  /** paid this calendar month, and since 6 April (this tax year) */
  paidMonth: number; paidMonthKeel: number; paidYear: number; paidYearKeel: number;
  /** owed or paid with a split whose Keel share is not set */
  shareUnknown: number;
}

/** Keel's money: what came in this month and tax year, what is owed now, and Keel's part of each. */
export function keelMoney(receivables: Receivable[], partOf: (r: Receivable) => KeelPart, today = todayIso()): KeelMoney {
  const [y, m, d] = today.split('-').map(Number);
  const taxStart = `${m > 4 || (m === 4 && d >= 6) ? y : y - 1}-04-06`;
  const month = today.slice(0, 7);
  const t: KeelMoney = { owed: 0, owedKeel: 0, overdue: 0, signing: 0, paidMonth: 0, paidMonthKeel: 0, paidYear: 0, paidYearKeel: 0, shareUnknown: 0 };
  for (const r of receivables) {
    const amount = r.amount ?? 0;
    const part = partOf(r);
    const keel = part.keel ?? amount;
    const unknownShare = r.kind === 'incentive' && part.keel === null && part.partners.length > 0;
    if (r.status === 'paid') {
      const on = r.paid_on ?? '';
      if (on >= taxStart && on <= today) { t.paidYear += amount; t.paidYearKeel += keel; if (unknownShare) t.shareUnknown += 1; }
      if (on.slice(0, 7) === month) { t.paidMonth += amount; t.paidMonthKeel += keel; }
      continue;
    }
    if (!isOpen(r)) continue;
    if (awaitingSignUp(r, today)) { t.signing += amount; continue; }
    t.owed += amount; t.owedKeel += keel;
    if (unknownShare) t.shareUnknown += 1;
    if (overdueDays(r, today) !== null) t.overdue += amount;
  }
  const p = (n: number) => Math.round(n * 100) / 100;
  return { ...t, owed: p(t.owed), owedKeel: p(t.owedKeel), overdue: p(t.overdue), signing: p(t.signing), paidMonth: p(t.paidMonth),
    paidMonthKeel: p(t.paidMonthKeel), paidYear: p(t.paidYear), paidYearKeel: p(t.paidYearKeel) };
}
