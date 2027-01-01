// Finances, December 2026 rework: the page leads with what Keel actually makes and what to do next.
//
// `financeTasks` is the "Do next" list: invoices to raise, money past its due date to chase, claims to submit, a first
// month's rent to check, and recent placements whose sign-up details are missing. Older placements still missing
// details are one line that opens Placements, so the list stays short.
// `keelMoney` adds up what came in, what is owed and what is coming, with Keel's own part of each (an incentive split
// with a partner counts Keel's share; one with no split recorded counts whole, so the figure says "up to" and by how much).

import type { Receivable } from './types';
import { todayIso } from './calls';
import { money, moneyFee, shortDay } from './format';
import { awaitingSignUp, firstRentLate, isOpen, KIND_LABEL, moneyStep, overdueDays } from './money';
import type { MoneyStep } from './money';
import { keelPartWords, placementToDo } from './placements';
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

const listWords = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** A task as one would say it: what to do, how late it is ("Late by 3 days"), and the line under it. `who` is the client's
 *  first name. */
export function taskWords(x: FinanceTask, who: string, part: KeelPart | null = null): { title: string; late: string | null; line: string } {
  const late = !x.late ? null : x.days ? `Late by ${x.days} ${x.days === 1 ? 'day' : 'days'}` : 'Late';
  if (x.view) return { title: `Finish ${who}'s sign-up`, late, line: `Still needs ${listWords(placementToDo(x.view))}` };
  const r = x.r;
  if (!r) return { title: `${x.count ?? 0} older ${x.count === 1 ? 'placement is' : 'placements are'} missing sign-up details`, late: null, line: 'Who it is split with, and the split in writing' };
  const amount = r.amount == null ? null : moneyFee(r.amount);
  const what = KIND_LABEL[r.kind].toLowerCase();
  if (x.kind === 'first_rent') return { title: `Check ${who}'s first rent came in`, late, line: `${r.payer}'s fee${amount ? ` of ${amount}` : ''} follows it` };
  const title = x.kind === 'claim' ? `Claim ${amount ?? 'the incentive'} from ${r.payer}` : `${x.kind === 'chase' ? 'Chase' : 'Invoice'} ${r.payer}${amount ? ` for ${amount}` : ''}`;
  const keeps = part ? keelPartWords(part) : null;
  return { title, late, line: [`The ${what} for ${who}${!late && r.due_on ? `, due ${shortDay(`${r.due_on}T12:00:00`)}` : ''}${amount ? '' : ', amount not set yet'}`, keeps].filter(Boolean).join('. ') };
}

export interface KeelMoney {
  /** owed now (signed up, not paid): the amounts to chase, and Keel's part of them */
  owed: number; owedKeel: number; overdue: number;
  /** offers waiting for sign up (recorded on Finances) */
  signing: number;
  /** paid this calendar month, and since 6 April (this tax year) */
  paidMonth: number; paidMonthKeel: number; paidYear: number; paidYearKeel: number;
  /** of those, incentives with no split recorded: they count whole in Keel's part until it is, so Keel's part is "up to" */
  owedUnrecorded: number; paidMonthUnrecorded: number;
}

/** Keel's money: what came in this month and tax year, what is owed now, and Keel's part of each. */
export function keelMoney(receivables: Receivable[], partOf: (r: Receivable) => KeelPart, today = todayIso()): KeelMoney {
  const [y, m, d] = today.split('-').map(Number);
  const taxStart = `${m > 4 || (m === 4 && d >= 6) ? y : y - 1}-04-06`;
  const month = today.slice(0, 7);
  const t: KeelMoney = { owed: 0, owedKeel: 0, overdue: 0, signing: 0, paidMonth: 0, paidMonthKeel: 0, paidYear: 0, paidYearKeel: 0, owedUnrecorded: 0, paidMonthUnrecorded: 0 };
  for (const r of receivables) {
    const amount = r.amount ?? 0;
    const part = partOf(r);
    const keel = part.keel ?? amount;
    const unrecorded = part.keel === null ? amount : 0;
    if (r.status === 'paid') {
      const on = r.paid_on ?? '';
      if (on >= taxStart && on <= today) { t.paidYear += amount; t.paidYearKeel += keel; }
      if (on.slice(0, 7) === month) { t.paidMonth += amount; t.paidMonthKeel += keel; t.paidMonthUnrecorded += unrecorded; }
      continue;
    }
    if (!isOpen(r)) continue;
    if (awaitingSignUp(r, today)) { t.signing += amount; continue; }
    t.owed += amount; t.owedKeel += keel;
    t.owedUnrecorded += unrecorded;
    if (overdueDays(r, today) !== null) t.overdue += amount;
  }
  const p = (n: number) => Math.round(n * 100) / 100;
  return { ...t, owed: p(t.owed), owedKeel: p(t.owedKeel), overdue: p(t.overdue), signing: p(t.signing), paidMonth: p(t.paidMonth),
    owedUnrecorded: p(t.owedUnrecorded), paidMonthUnrecorded: p(t.paidMonthUnrecorded),
    paidMonthKeel: p(t.paidMonthKeel), paidYear: p(t.paidYear), paidYearKeel: p(t.paidYearKeel) };
}

/** "Keel keeps £1,906", or "Keel keeps up to £4,000 (£3,902 has no split recorded)" while a split is still to record. */
export function keelKeepsWords(all: number, keel: number, unrecorded: number, paid = false): string | null {
  const keeps = paid ? 'Keel kept' : 'Keel keeps';
  if (unrecorded > 0.5) return `${keeps} up to ${money(keel)} (${money(unrecorded)} has no split recorded)`;
  return Math.round(keel) !== Math.round(all) ? `${keeps} ${money(keel)}` : null;
}

/** Placements whose incentive has no split recorded: the guided list on Finances, biggest first. */
export function splitsToRecord(views: PlacementView[]): { views: PlacementView[]; amount: number } {
  const list = views.filter((v) => v.incentive && v.placement?.keel_share_pct == null)
    .sort((a, b) => (b.incentive?.amount ?? 0) - (a.incentive?.amount ?? 0));
  return { views: list, amount: list.reduce((s, v) => s + (v.incentive?.amount ?? 0), 0) };
}
