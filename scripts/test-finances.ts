// Checks for the Finances rework (December 2026): each fee's next step, Keel's part of a split incentive, the Do next
// list and the figures at the top. Run with: npx tsx scripts/test-finances.ts
import { moneyStep } from '../src/lib/money';
import { keelPartOf, keelPartWords, placementForReceivable, placementView } from '../src/lib/placements';
import type { Placement } from '../src/lib/placements';
import { financeTasks, keelMoney } from '../src/lib/financesToDo';
import type { Deal, Receivable } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};
const today = '2026-12-20';
let n = 0;
const rec = (p: Partial<Receivable>): Receivable => ({ id: `r${++n}`, kind: 'incentive', applicant_id: 'a1', deal_id: 'd1', property_address: '1 Sample Road', payer: 'Brent council',
  provider_id: null, amount: 5000, sign_up_on: '2026-12-18', due_on: '2026-12-18', claim_submitted_on: null, status: 'due', paid_on: null, notes: null,
  due_after: 'sign_up', first_rent_paid_on: null, first_rent_due_on: null, invoice_number: null, invoiced_on: null, created_at: '', updated_at: '', ...p });
const pl = (p: Partial<Placement>): Placement => ({ id: 'pl1', applicant_id: 'a1', property_id: null, deal_id: 'd1', council: null, move_in_date: '2026-12-17', rent_pcm: null,
  route: 'officer', provider_id: 'sle', fee_type: 'incentive', keel_share_pct: 44, invoiced_by: 'keel', split_agreed_in_writing: true,
  split_document_url: 'https://docs.example/split', renters_rights_sheet_on: '2026-12-17', fee_splits: [{ partner: 'SLE', pct: 56 }], notes: null, created_at: '', updated_at: '', ...p });
const deal = (p: Partial<Deal>): Deal => ({ id: 'd1', applicant_id: 'a1', property_id: null, address: '1 Sample Road', status: 'moved_in', viewing_at: null,
  move_in_on: '2026-12-17', fell_through_reason: null, notes: null, created_at: '', updated_at: '2026-12-17', ...p });

// ── the next step ─────────────────────────────────────────────────
check('no sign-up date: mark signed up', moneyStep(rec({ sign_up_on: null, due_on: null, status: 'to_claim' }), false, today) === 'sign_up');
check('owed with no invoice: raise the invoice, even when late', moneyStep(rec({}), false, today) === 'invoice');
check('the partner invoices: never asks Keel to raise one', moneyStep(rec({}), true, today) === 'chase');
check('invoiced and late: chase', moneyStep(rec({ status: 'invoiced', invoice_number: 'KL-INV-0106' }), false, today) === 'chase');
check('invoiced, not due yet: only Mark paid is left', moneyStep(rec({ status: 'invoiced', invoice_number: 'KL-INV-0107', due_on: '2027-01-06' }), false, today) === 'wait');
check('an incentive still to claim: claim it', moneyStep(rec({ status: 'to_claim', due_on: '2027-01-10' }), false, today) === 'claim');
check('waits for the first rent', moneyStep(rec({ kind: 'letting_fee', due_after: 'first_rent', due_on: null }), false, today) === 'first_rent');
check('paid: done', moneyStep(rec({ status: 'paid', paid_on: '2026-12-19' }), false, today) === 'done');

// ── Keel's part ───────────────────────────────────────────────────
const lara = keelPartOf(rec({}), pl({}));
check("Keel's share of a split incentive, and the partner's", lara.keel === 2200 && lara.partners[0]?.amount === 2800, JSON.stringify(lara));
check('in words', keelPartWords(lara) === 'Keel keeps £2,200 (44%), SLE £2,800' && keelPartWords(lara, true)?.startsWith('Keel kept £2,200') === true, keelPartWords(lara) ?? '');
check('a letting fee is all Keel\'s and says nothing', keelPartOf(rec({ kind: 'letting_fee', amount: 230.77 }), pl({})).keel === 230.77
  && keelPartWords(keelPartOf(rec({ kind: 'letting_fee', amount: 230.77 }), pl({}))) === null);
check('no share set: not known', keelPartOf(rec({}), pl({ keel_share_pct: null })).keel === null && keelPartWords(keelPartOf(rec({}), pl({ keel_share_pct: null }))) === null);
check('a 100% share says nothing', keelPartWords(keelPartOf(rec({}), pl({ keel_share_pct: 100, fee_splits: [] }))) === null);
check('pence kept: 36.7% of £750', keelPartOf(rec({ amount: 750 }), pl({ keel_share_pct: 36.7, fee_splits: [{ partner: 'AMPM', pct: 63.3 }] })).keel === 275.25);
check('the placement on the deal is found', placementForReceivable(rec({}), [pl({ id: 'x', deal_id: 'd9' }), pl({})])?.id === 'pl1');
check("no deal on the fee: the client's only placement", placementForReceivable(rec({ deal_id: null }), [pl({})])?.id === 'pl1');
check('no deal and two placements: none guessed', placementForReceivable(rec({ deal_id: null }), [pl({}), pl({ id: 'pl2', deal_id: 'd2' })]) === null);

// ── Do next ───────────────────────────────────────────────────────
const views = [placementView(deal({}), pl({ split_agreed_in_writing: false, keel_share_pct: null }), [], []),
  placementView(deal({ id: 'd2', applicant_id: 'a2', move_in_on: '2026-07-08', updated_at: '2026-07-08' }), pl({ id: 'pl2', applicant_id: 'a2', deal_id: 'd2', split_agreed_in_writing: false }), [], [])];
const tasks = financeTasks([
  rec({}),                                                                              // 2 days late, not invoiced
  rec({ applicant_id: 'a3', deal_id: 'd3', status: 'invoiced', invoice_number: 'KL-INV-0100', due_on: '2026-12-10' }), // 10 days late
  rec({ applicant_id: 'a4', deal_id: 'd4', kind: 'letting_fee', amount: 230.77, due_on: '2027-01-16' }), // due later, not invoiced
  rec({ applicant_id: 'a5', deal_id: 'd5', status: 'invoiced', invoice_number: 'KL-INV-0101', due_on: '2027-01-06' }), // nothing to do
  rec({ applicant_id: 'a6', deal_id: 'd6', sign_up_on: null, due_on: null, status: 'to_claim' }), // waiting for sign up: not a task
  rec({ applicant_id: 'a7', deal_id: 'd7', status: 'paid', paid_on: '2026-12-17' }),
], views, () => false, { today });
check('Do next: late first, longest late first, then the invoice due later, then sign-ups',
  tasks.map((x) => `${x.kind}:${x.applicantId ?? ''}`).join(' ') === 'chase:a3 invoice:a1 sign_up_details:a1 invoice:a4 older_placements:', tasks.map((x) => `${x.kind}:${x.applicantId}`).join(' '));
check('Do next: an older placement is one line with its count', tasks.find((x) => x.kind === 'older_placements')?.count === 1);
check('Do next: a missing split in writing makes a recent sign-up late', tasks.find((x) => x.kind === 'sign_up_details')?.late === true);
check('Do next: the days late are counted', tasks[0].days === 10 && tasks[1].days === 2);

// ── the figures at the top ────────────────────────────────────────
const k = keelMoney([
  rec({ status: 'invoiced', invoice_number: 'KL-INV-0106' }),                                         // £5,000 owed, Keel keeps £2,200, overdue
  rec({ applicant_id: 'a2', deal_id: 'd2', kind: 'letting_fee', amount: 230.77, due_on: '2027-01-16' }), // owed, all Keel's
  rec({ applicant_id: 'a3', deal_id: 'd3', status: 'paid', paid_on: '2026-12-16', amount: 2000 }),       // paid this month, no placement: whole
  rec({ applicant_id: 'a4', deal_id: 'd4', status: 'paid', paid_on: '2026-08-20', amount: 8000 }),       // this tax year, 27.5%
  rec({ applicant_id: 'a5', deal_id: 'd5', status: 'paid', paid_on: '2026-03-01', amount: 999 }),        // last tax year
  rec({ applicant_id: 'a6', deal_id: 'd6', sign_up_on: null, due_on: null, status: 'to_claim', amount: 2475 }), // offer, waiting for sign up
], (r) => keelPartOf(r, placementForReceivable(r, [pl({}), pl({ id: 'p4', applicant_id: 'a4', deal_id: 'd4', keel_share_pct: 27.5 })])), today);
check('owed now and Keel\'s part of it', k.owed === 5230.77 && k.owedKeel === 2430.77 && k.overdue === 5000, JSON.stringify(k));
check('waiting for sign up is kept apart', k.signing === 2475);
check('came in this month and since 6 April, with Keel\'s part', k.paidMonth === 2000 && k.paidMonthKeel === 2000 && k.paidYear === 10000 && k.paidYearKeel === 4200, JSON.stringify(k));

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
