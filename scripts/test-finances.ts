// Checks for the Finances rework (December 2026): each fee's next step, Keel's part of a split incentive, the Do next
// list and the figures at the top. Run with: npx tsx scripts/test-finances.ts
import { moneyStep } from '../src/lib/money';
import { keelPartOf, keelPartWords, placementForReceivable, placementToDo, placementView, usualSplit } from '../src/lib/placements';
import type { Placement } from '../src/lib/placements';
import { financeTasks, keelKeepsWords, keelMoney, splitsToRecord, taskWords } from '../src/lib/financesToDo';
import { keelByMonth, moneyStages, owedByPayer, splitSince, taxYearStart } from '../src/lib/financeCharts';
import type { Potential } from '../src/lib/money';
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

// ── what to do, in words ──────────────────────────────────────────
const say = (r: Receivable, viaPartner = false) => { const [x] = financeTasks([r], [], () => viaPartner, { today }); return x ? taskWords(x, 'Ella', keelPartOf(r, pl({}))) : null; };
const inv = say(rec({}));
check('an invoice that is late: who, how much, how late, for whom and what Keel keeps', inv?.title === 'Invoice Brent council for £5,000' && inv.late === 'Late by 2 days' && inv.line === 'The incentive for Ella. Keel keeps £2,200 (44%), SLE £2,800', JSON.stringify(inv));
const soon = say(rec({ kind: 'letting_fee', payer: 'SLE', amount: 230.77, due_on: '2027-01-11' }));
check('not late: when it is due', soon?.title === 'Invoice SLE for £230.77' && soon.late === null && soon.line === 'The letting fee for Ella, due Mon 11 Jan', JSON.stringify(soon));
check('one day late is a day', say(rec({ status: 'invoiced', invoice_number: 'KL-INV-0101', due_on: '2026-12-19' }))?.late === 'Late by 1 day' && say(rec({ status: 'invoiced', invoice_number: 'KL-INV-0101' }))?.title === 'Chase Brent council for £5,000');
check('a claim, with and without its amount', say(rec({ status: 'to_claim', due_on: null }))?.title === 'Claim £5,000 from Brent council' && say(rec({ status: 'to_claim', due_on: null, amount: null }))?.line === 'The incentive for Ella, amount not set yet', JSON.stringify(say(rec({ status: 'to_claim', due_on: null, amount: null }))));
const rent = say(rec({ kind: 'letting_fee', payer: 'SLE', amount: 400, due_after: 'first_rent', due_on: null, first_rent_due_on: '2026-12-16' }));
check('a first rent to check', rent?.title === "Check Ella's first rent came in" && rent.late === 'Late by 4 days' && rent.line === "SLE's fee of £400 follows it", JSON.stringify(rent));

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

// ── "up to", until a split is recorded (FIN-1) ─────────────────────
check('an incentive with no split recorded is counted apart', k.paidMonthUnrecorded === 2000 && k.owedUnrecorded === 0);
check('"up to", with the unrecorded amount beside it', keelKeepsWords(5981, 5808, 3902) === 'Keel keeps up to £5,808 (£3,902 has no split recorded)', String(keelKeepsWords(5981, 5808, 3902)));
check('all recorded: a plain figure, and nothing when it is all Keel\'s', keelKeepsWords(5000, 2200, 0) === 'Keel keeps £2,200' && keelKeepsWords(500, 500, 0) === null);
{
  const mk = (n: string, amount: number, p: Placement | null) => placementView(deal({ id: `dd${n}`, applicant_id: `aa${n}` }), p && { ...p, deal_id: `dd${n}`, applicant_id: `aa${n}` }, [rec({ id: `rr${n}`, applicant_id: `aa${n}`, deal_id: `dd${n}`, amount })], []);
  const before = [mk('1', 1000, pl({ keel_share_pct: null })), mk('2', 2902, null), mk('3', 5000, pl({}))];
  const s = splitsToRecord(before);
  check('the guided list: only the unrecorded ones, biggest first, with their total', s.views.map((v) => v.deal.id).join() === 'dd2,dd1' && s.amount === 3902, JSON.stringify(s.amount));
  const after = splitsToRecord([mk('1', 1000, pl({ keel_share_pct: 40 })), before[1], before[2]]);
  check('recording one takes it off the list', after.views.map((v) => v.deal.id).join() === 'dd2');
  const whole = mk('1', 1000, pl({ keel_share_pct: 100, split_agreed_in_writing: false, fee_splits: [] }));
  check('all Keel\'s: no split in writing is asked for', !whole.flags.some((f) => f.key === 'no_written_split') && !placementToDo(whole).includes('the split in writing') && whole.keelShare === 1000);
}
check('a partner\'s usual split is offered; none set, none offered', JSON.stringify(usualSplit({ name: 'Partner One', rules: { split_pct: 44 } })) === '{"pct":44,"with":"Partner One"}' && usualSplit({ name: 'Partner One', rules: {} }) === null && usualSplit(null) === null);

// ── the charts (At a glance) ──────────────────────────────────────
check('the tax year starts on 6 April', taxYearStart('2026-12-20') === '2026-04-06' && taxYearStart('2026-04-05') === '2025-04-06' && taxYearStart('2026-04-06') === '2026-04-06');
const chartRows = [
  rec({ status: 'invoiced', invoice_number: 'KL-INV-0106', payer: 'Brent council' }),                                   // £5,000 late (due 18 Dec), Keel 44%
  rec({ applicant_id: 'a2', deal_id: 'd2', kind: 'letting_fee', amount: 230.77, due_on: '2027-01-16', payer: 'SLE' }),     // due in January, all Keel's
  rec({ applicant_id: 'a3', deal_id: 'd3', status: 'paid', paid_on: '2026-12-16', amount: 2000, sign_up_on: '2026-12-01' }), // came in this month, whole
  rec({ applicant_id: 'a4', deal_id: 'd4', status: 'paid', paid_on: '2026-08-20', amount: 8000, sign_up_on: '2026-08-01' }), // August, 27.5%
  rec({ applicant_id: 'a5', deal_id: 'd5', due_on: '2026-03-10', sign_up_on: '2026-02-01', amount: 1000, payer: 'Harrow council' }), // late from before the chart
  rec({ applicant_id: 'a6', deal_id: 'd6', sign_up_on: null, due_on: null, status: 'to_claim', amount: 2475 }),            // waiting for sign up
  rec({ applicant_id: 'a7', deal_id: 'd7', due_after: 'first_rent', due_on: null, amount: 300, kind: 'letting_fee', payer: 'SLE' }), // no due date yet
];
const chartPlacements = [pl({}), pl({ id: 'p4', applicant_id: 'a4', deal_id: 'd4', keel_share_pct: 27.5, fee_splits: [{ partner: 'KPL', pct: 72.5 }] })];
const chartPart = (r: Receivable) => keelPartOf(r, placementForReceivable(r, chartPlacements));
const mc = keelByMonth(chartRows, chartPart, today);
const dec = mc.months.find((m) => m.month === '2026-12')!;
const jan = mc.months.find((m) => m.month === '2027-01')!;
const aug = mc.months.find((m) => m.month === '2026-08')!;
check('by month: six months back, this one, three ahead', mc.months.length === 9 && mc.months[0].month === '2026-07' && mc.months[8].month === '2027-03');
check('by month: Keel\'s part came in, by the month it was paid', dec.cameIn === 2000 && aug.cameIn === 2200 && aug.all.cameIn === 8000, `${dec.cameIn} ${aug.cameIn}`);
check('by month: late money sits in the month it fell due', dec.late === 2200 && dec.all.late === 5000 && dec.current);
check('by month: due later, not late', jan.due === 230.77 && jan.late === 0 && jan.future);
check('by month: late from before the chart and money with no due date are said apart', mc.lateBefore === 1000 && mc.undated === 300, JSON.stringify([mc.lateBefore, mc.undated]));
check('by month: an offer waiting for sign up is not on it', mc.months.every((m) => m.due !== 2475));

const pot = (status: Potential['deal']['status'], amount: number | null, id: string): Potential => ({ deal: deal({ id, applicant_id: id, status }), property: null, provider: null,
  payer: 'SLE', rent: null, basis: null, rate: null, amount });
const st = moneyStages(chartRows, [pot('viewing', 900, 'v1'), pot('viewed', null, 'v2'), pot('offered', 1100, 'o1')], chartPart, today);
const stage = (k: string) => st.find((s) => s.key === k)!;
check('road: viewings, with the unpriced ones counted', stage('viewing').amount === 900 && stage('viewing').count === 2 && stage('viewing').unknown === 1);
check('road: offers take in those waiting for sign up', stage('offer').amount === 1100 + 2475 && stage('offer').count === 2, JSON.stringify(stage('offer')));
check('road: owed now in Keel\'s part', stage('owed').amount === 2200 + 230.77 + 1000 + 300, String(stage('owed').amount));
check('road: came in since 6 April in Keel\'s part', stage('came_in').amount === 4200 && stage('came_in').count === 2);

const owedBy = owedByPayer(chartRows, today);
check('who owes: most first, in full, the late part apart', owedBy[0].payer === 'Brent council' && owedBy[0].late === 5000 && owedBy[0].onTime === 0
  && owedBy.find((p) => p.payer === 'SLE')?.onTime === 530.77, JSON.stringify(owedBy));
const many = owedByPayer(['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((p, i) => rec({ id: `m${i}`, payer: p, amount: 1000 - i * 10, due_on: '2027-02-01' })), today, 5);
check('who owes: past five, the rest fold into one line', many.length === 5 && many[4].payer === '3 others' && many[4].others === 3);

const sp = splitSince(chartRows, chartPart, today);
const spOf = (k: string) => sp.parts.find((p) => p.key === k)?.amount ?? 0;
check('who gets what: Keel\'s part and each partner\'s, partners most first', spOf('keel') === 2200 + 230.77 + 2200 + 300 && spOf('partner:SLE') === 2800 && spOf('partner:KPL') === 5800 && sp.parts[1].name === 'KPL', JSON.stringify(sp.parts));
check('who gets what: an incentive with no placement is said, not counted as Keel\'s', spOf('unknown') === 2000);
check('who gets what: only this tax year, signed up', sp.from === '2026-04-06' && Math.round(sp.total) === Math.round(2200 + 230.77 + 2200 + 300 + 2800 + 5800 + 2000));
const noShare = splitSince([rec({ id: 'ns', applicant_id: 'zz', deal_id: 'zz', amount: 3000 })], chartPart, today);
check('who gets what: an incentive with no placement is Split not recorded', noShare.parts.length === 1 && noShare.parts[0].kind === 'unknown' && noShare.parts[0].amount === 3000);

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
