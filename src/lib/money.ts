// Finances: money owed to Keel for a placement (receivables), what could come
// in from clients with a viewing booked or further (potentials), and when it all falls
// due (the calendar). A receivable is the letting fee (from a provider such as
// Watermint or Zuber, or the landlord) or a council incentive. The page is
// called "Finances"; files and the activity kind keep the name "money" they
// were built with.
//
// A fee is typed in, or worked out from the property's rent: a percentage of
// a month's rent, or a number of weeks' rent (a week is pcm × 12 ÷ 52).
//
// The due date is worked out from the sign-up date: a provider's own rule if
// it has one ("1 month after sign up"), otherwise the team's standard in
// Settings. Some providers only pay once the client's first month's rent is
// in: those fees wait for it, with the date it is expected on the calendar,
// and fall due once it is marked paid. Any date can be changed by hand.
// Anything open and past its due date is overdue, so nothing is forgotten.

import type {
  Applicant, Deal, DealStatus, DueFrom, DueRule, FeeBasis, Property, Provider, ProviderRules, Receivable, ReceivableKind, ReceivableStatus,
} from './types';
import { activeSettings } from './settings';
import { isoDay, todayIso } from './calls';
import { money, moneyFee, monthName, shortDay } from './format';
import { lhaCheck } from './lha';
import { providerFor } from './requests';
import { fillTemplate } from './template';

export const KIND_LABEL: Record<ReceivableKind, string> = { letting_fee: 'Letting fee', incentive: 'Incentive' };
export const STATUS_LABEL: Record<ReceivableStatus, string> = {
  due: 'Due', invoiced: 'Invoiced', chased: 'Chased', paid: 'Paid', to_claim: 'To claim', submitted: 'Claim submitted', declined: 'Declined',
};
/** The statuses each kind moves through. */
export const STATUSES: Record<ReceivableKind, ReceivableStatus[]> = {
  letting_fee: ['due', 'invoiced', 'chased', 'paid'],
  incentive: ['due', 'to_claim', 'submitted', 'invoiced', 'chased', 'paid', 'declined'],
};
export const LANDLORD = 'Landlord';

const pence = (n: number) => Math.round(n * 100) / 100;
const dayNumber = (iso: string) => Math.round(new Date(`${iso}T12:00:00`).getTime() / 86_400_000);

// ── Working out a fee from the rent ────────────────────────────────

export const BASIS_LABEL: Record<FeeBasis, string> = { fixed: '£ amount', percent: '% of rent', weeks: 'Weeks of rent' };

/** A week's rent from a monthly one: pcm × 12 ÷ 52. */
const weeklyRent = (pcm: number) => (pcm * 12) / 52;

/** The fee: a set amount, a percentage of a month's rent, or a number of weeks' rent. Null when the rent it needs is not known. */
export function feeFrom(basis: FeeBasis, rate: number | null | undefined, rentPcm: number | null | undefined): number | null {
  if (rate == null || !Number.isFinite(rate) || rate < 0) return null;
  if (basis === 'fixed') return pence(rate);
  if (rentPcm == null || !Number.isFinite(rentPcm) || rentPcm <= 0) return null;
  return pence(basis === 'percent' ? (rentPcm * rate) / 100 : weeklyRent(rentPcm) * rate);
}

const plain = (n: number) => String(pence(n));

/** "1 week's rent", "2 weeks' rent", "50% of a month's rent", "£300" */
export function basisRule(basis: FeeBasis, rate: number): string {
  if (basis === 'percent') return `${plain(rate)}% of a month's rent`;
  if (basis === 'weeks') return rate === 1 ? '1 week\'s rent' : `${plain(rate)} weeks' rent`;
  return moneyFee(rate);
}

/** "1 week's rent at £1,250 pcm" for a fee worked out from the rent; null for one typed in. */
export function basisWords(r: Pick<Partial<Receivable>, 'fee_basis' | 'fee_rate' | 'rent_pcm'>): string | null {
  if (!r.fee_basis || r.fee_basis === 'fixed' || r.fee_rate == null) return null;
  return `${basisRule(r.fee_basis, r.fee_rate)}${r.rent_pcm ? ` at ${money(r.rent_pcm)} pcm` : ''}`;
}

/** A provider's usual letting fee: worked out from the rent, or a set amount; null when it has none. */
export function usualFee(rules: ProviderRules | null | undefined): { basis: FeeBasis; rate: number } | null {
  if (!rules) return null;
  if ((rules.fee_basis === 'percent' || rules.fee_basis === 'weeks') && rules.fee_rate) return { basis: rules.fee_basis, rate: rules.fee_rate };
  if (rules.fee_amount) return { basis: 'fixed', rate: rules.fee_amount };
  return null;
}

/** "1 week's rent", "£300": a provider's usual fee in words, or null. */
export function usualFeeWords(rules: ProviderRules | null | undefined): string | null {
  const f = usualFee(rules);
  return f ? basisRule(f.basis, f.rate) : null;
}

type RentFields = Pick<Property, 'address_line' | 'postcode' | 'borough' | 'property_type' | 'bedrooms' | 'rent_pcm' | 'rent_text'> & Pick<Partial<Property>, 'lha_area'>;

/** A property's monthly rent: as listed, or worked out from a rent written as "1-Bed LHA". */
export function rentOf(p: RentFields | null | undefined): number | null {
  if (!p) return null;
  if (p.rent_pcm != null) return Number(p.rent_pcm);
  return lhaCheck({ ...p, lha_area: p.lha_area ?? null })?.rent ?? null;
}

// ── Due dates ──────────────────────────────────────────────────────

/** A date plus a rule. Months keep the day where they can: 31 January plus 1 month is the last day of February. */
export function addRule(dayIso: string, rule: Pick<DueRule, 'n' | 'unit'>): string {
  const [y, m, d] = dayIso.split('-').map(Number);
  if (rule.unit === 'months') {
    const target = new Date(y, m - 1 + rule.n, 1);
    const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    return isoDay(new Date(target.getFullYear(), target.getMonth(), Math.min(d, last)));
  }
  return isoDay(new Date(y, m - 1, d + rule.n * (rule.unit === 'weeks' ? 7 : 1)));
}

/** "1 month after sign up", "7 days after the first month's rent is paid", "when the first month's rent is paid" */
export function ruleWords(r: DueRule): string {
  const gap = `${r.n} ${r.n === 1 ? r.unit.slice(0, -1) : r.unit}`;
  if (r.from === 'first_rent') return r.n === 0 ? 'when the first month\'s rent is paid' : `${gap} after the first month's rent is paid`;
  return r.n === 0 ? 'on sign up' : `${gap} after sign up`;
}

/**
 * A client referred directly by a housing officer: their council incentive comes with them and falls due on sign up
 * (Team settings), rather than being claimed afterwards.
 */
export const fromHousingOfficer = (a: Pick<Applicant, 'officer_name' | 'officer_email' | 'officer_phone' | 'source'> | null | undefined) =>
  !!a && (!!(a.officer_name?.trim() || a.officer_email?.trim() || a.officer_phone?.trim()) || a.source === 'officer');

/** An incentive that came with the referral rather than being claimed: no claim stage and no claim date. */
export const cameWithReferral = (r: Pick<Receivable, 'kind' | 'status'> & Pick<Partial<Receivable>, 'claim_submitted_on'>) =>
  r.kind === 'incentive' && !r.claim_submitted_on && r.status !== 'to_claim' && r.status !== 'submitted';

/** The statuses an incentive can have: one that came with the referral is simply owed, a claimed one goes through its claim. */
export const incentiveStatuses = (referral: boolean): ReceivableStatus[] =>
  (referral ? ['due', 'invoiced', 'chased', 'paid', 'declined'] : ['to_claim', 'submitted', 'chased', 'paid', 'declined']);

/** What raising an invoice moves a fee or incentive on to (refinement item 5): due becomes invoiced, an incentive still
 *  to claim becomes claim submitted; anything further along stays as it is. */
export function statusOnInvoice(r: Pick<Receivable, 'status'>): Pick<Receivable, 'status'> & Partial<Pick<Receivable, 'claim_submitted_on'>> | null {
  if (r.status === 'due') return { status: 'invoiced' };
  if (r.status === 'to_claim') return { status: 'submitted', claim_submitted_on: todayIso() };
  return null;
}

/** The rule that applies: the provider's own for a letting fee, else the team's standard; for an incentive, the housing officer rule when it came with one. */
export function dueRuleFor(kind: ReceivableKind, provider?: Pick<Provider, 'rules'> | null, officer = false): DueRule {
  const s = activeSettings();
  if (kind === 'incentive') return officer ? s.officerIncentiveDue : s.incentiveDue;
  return provider?.rules?.fee_due ?? s.feeDue;
}

/** When the client's first month's rent is expected: the team's usual gap after sign up. */
export const firstRentExpected = (signUpOn: string | null | undefined) =>
  (signUpOn ? addRule(signUpOn, activeSettings().firstRentExpected) : null);

/** How long after `from` it falls due: the payer's own rule if it counts from the same thing, else a standard. */
export function gapFor(kind: ReceivableKind, from: DueFrom, provider?: Pick<Provider, 'rules'> | null, officer = false): DueRule {
  const rule = dueRuleFor(kind, provider, officer);
  if ((rule.from ?? 'sign_up') === from) return rule;
  if (from === 'first_rent') return { n: 0, unit: 'days', from };
  const team = kind === 'incentive' ? dueRuleFor('incentive', null, officer) : activeSettings().feeDue;
  return (team.from ?? 'sign_up') === 'sign_up' ? team : { n: 1, unit: 'months', from: 'sign_up' };
}

type DueFields = Pick<Receivable, 'kind' | 'sign_up_on'> & Pick<Partial<Receivable>, 'due_after' | 'first_rent_due_on' | 'first_rent_paid_on'>;

/** When it falls due: counted from sign up, or for a fee that waits for the first month's rent, from the day that is paid (or expected). */
export function dueOn(r: DueFields, provider?: Pick<Provider, 'rules'> | null, officer = false): string | null {
  const from = r.due_after ?? 'sign_up';
  const gap = gapFor(r.kind, from, provider, officer);
  if (from === 'first_rent') {
    const base = r.first_rent_paid_on ?? r.first_rent_due_on ?? firstRentExpected(r.sign_up_on);
    return base ? addRule(base, gap) : null;
  }
  return r.sign_up_on ? addRule(r.sign_up_on, gap) : null;
}

/** When it falls due under the payer's rule, from the sign-up date; null without one. */
export function dueDate(kind: ReceivableKind, signUpOn: string | null, provider?: Pick<Provider, 'rules'> | null, officer = false): string | null {
  return dueOn({ kind, sign_up_on: signUpOn, due_after: dueRuleFor(kind, provider, officer).from ?? 'sign_up' }, provider, officer);
}

// ── What is owed ───────────────────────────────────────────────────

export const isOpen = (r: Pick<Receivable, 'status'>) => r.status !== 'paid' && r.status !== 'declined';

type WaitFields = Pick<Receivable, 'status'> & Pick<Partial<Receivable>, 'due_after' | 'first_rent_paid_on' | 'first_rent_due_on'>;

/** Still owed, and waiting for the client's first month's rent, which is not in yet. Not overdue while it waits. */
export const awaitingFirstRent = (r: WaitFields) => isOpen(r) && r.due_after === 'first_rent' && !r.first_rent_paid_on;

/**
 * Still waiting for the client to sign up: no sign-up date yet, or one still to come. Not owed yet (and never overdue):
 * it counts as potential until they sign up, when moving them in on Progress (or Signed up) dates it and it falls due.
 */
export const awaitingSignUp = (r: Pick<Receivable, 'status'> & Pick<Partial<Receivable>, 'sign_up_on'>, today = todayIso()) =>
  isOpen(r) && (r.sign_up_on === null || (!!r.sign_up_on && r.sign_up_on > today));

/** Signing a fee or incentive up on a day: the sign-up date, and the due date (and expected first rent) worked out again from it. */
export function signUpPatch(r: Receivable | ReceivableDraft, onDay: string, provider?: Pick<Provider, 'rules'> | null): Pick<Receivable, 'sign_up_on' | 'due_on'> & Pick<Partial<Receivable>, 'first_rent_due_on'> {
  const waits = r.due_after === 'first_rent' && !r.first_rent_paid_on;
  const next = { ...r, sign_up_on: onDay, ...(waits ? { first_rent_due_on: firstRentExpected(onDay) } : {}) };
  return {
    sign_up_on: onDay, due_on: dueOn(next, provider, cameWithReferral(r)),
    ...(waits ? { first_rent_due_on: next.first_rent_due_on } : {}),
  };
}

/**
 * When a client moves in, what signs up with that deal: anything already on the deal, and anything of theirs still waiting
 * for a sign-up (incentives from any of their deals, which go with the client; letting fees with no deal). Paid and declined stay.
 */
export function signingUpWith<T extends Receivable>(theirs: T[], deal: Pick<Deal, 'id'>, onDay: string, today = todayIso()): T[] {
  return theirs.filter((r) => isOpen(r) && r.sign_up_on !== onDay
    && (r.deal_id === deal.id || (awaitingSignUp(r, today) && (r.kind === 'incentive' || !r.deal_id))));
}

/** Days past the date the first month's rent was expected, while it is still not marked paid; null otherwise. */
export function firstRentLate(r: WaitFields, today = todayIso()): number | null {
  if (!awaitingFirstRent(r) || !r.first_rent_due_on || r.first_rent_due_on >= today) return null;
  return dayNumber(today) - dayNumber(r.first_rent_due_on);
}

/** Days past its due date, for something still owed; null if it is not overdue (or still waits for the first rent). */
export function overdueDays(r: Pick<Receivable, 'status' | 'due_on'> & Pick<Partial<Receivable>, 'due_after' | 'first_rent_paid_on' | 'sign_up_on'>, today = todayIso()): number | null {
  if (!isOpen(r) || !r.due_on || r.due_on >= today || awaitingFirstRent(r) || awaitingSignUp(r, today)) return null;
  return dayNumber(today) - dayNumber(r.due_on);
}

/** Everything still to come in, soonest due first (so overdue comes first); undated last, then what waits for a sign-up. */
export function owed(list: Receivable[], today = todayIso()): Receivable[] {
  return list.filter(isOpen).sort((a, b) => {
    const wa = awaitingSignUp(a, today), wb = awaitingSignUp(b, today);
    if (wa !== wb) return wa ? 1 : -1;
    if (!a.due_on !== !b.due_on) return a.due_on ? -1 : 1;
    return (a.due_on ?? '').localeCompare(b.due_on ?? '') || a.created_at.localeCompare(b.created_at);
  });
}

export interface MoneyTotals {
  owed: number; owedCount: number; overdue: number; overdueCount: number; soon: number; soonCount: number; paid30: number; unpriced: number;
  /** waiting for a first month's rent; checkRent of them should have had it by now */
  waiting: number; waitingCount: number; checkRent: number;
  /** waiting for the client to sign up: not owed yet, so not in owed (signingUnpriced of them have no amount yet) */
  signing: number; signingCount: number; signingUnpriced: number;
}

/** Totals for the top of the Finances page. "Soon" is due within 7 days; "unpriced" counts owed items with no amount yet.
 *  Anything waiting for the client to sign up is kept apart: it is not owed until they do. */
export function totals(list: Receivable[], today = todayIso()): MoneyTotals {
  const t: MoneyTotals = {
    owed: 0, owedCount: 0, overdue: 0, overdueCount: 0, soon: 0, soonCount: 0, paid30: 0, unpriced: 0, waiting: 0, waitingCount: 0, checkRent: 0,
    signing: 0, signingCount: 0, signingUnpriced: 0,
  };
  const week = isoDay(new Date(new Date(`${today}T12:00:00`).getTime() + 7 * 86_400_000));
  const monthAgo = isoDay(new Date(new Date(`${today}T12:00:00`).getTime() - 30 * 86_400_000));
  for (const r of list) {
    const amount = r.amount ?? 0;
    if (r.status === 'paid') { if ((r.paid_on ?? '') >= monthAgo) t.paid30 += amount; continue; }
    if (!isOpen(r)) continue;
    if (awaitingSignUp(r, today)) {
      t.signing += amount; t.signingCount += 1;
      if (r.amount == null) t.signingUnpriced += 1;
      continue;
    }
    t.owed += amount; t.owedCount += 1;
    if (r.amount == null) t.unpriced += 1;
    if (awaitingFirstRent(r)) {
      t.waiting += amount; t.waitingCount += 1;
      if (firstRentLate(r, today) !== null) t.checkRent += 1;
    } else if (overdueDays(r, today) !== null) { t.overdue += amount; t.overdueCount += 1; }
    else if (r.due_on && r.due_on <= week) { t.soon += amount; t.soonCount += 1; }
  }
  return t;
}

const day = (iso: string) => shortDay(`${iso}T12:00:00`);

/** "Overdue 5 days", "Due today", "Due Thu 9 Oct", "Waiting for first rent, Fri 6 Nov", "Waiting for sign up", "No due date" */
export function dueWords(r: Pick<Receivable, 'status' | 'due_on'> & Pick<Partial<Receivable>, 'due_after' | 'first_rent_paid_on' | 'first_rent_due_on' | 'sign_up_on'>, today = todayIso()): string {
  if (awaitingSignUp(r, today)) return r.sign_up_on ? `Waiting for sign up, ${day(r.sign_up_on)}` : 'Waiting for sign up';
  if (awaitingFirstRent(r)) {
    if (!r.first_rent_due_on) return 'Waiting for first rent';
    return firstRentLate(r, today) !== null ? `Check first rent, expected ${day(r.first_rent_due_on)}` : `Waiting for first rent, ${day(r.first_rent_due_on)}`;
  }
  if (!r.due_on) return 'No due date';
  const late = overdueDays(r, today);
  if (late !== null) return `Late by ${late} ${late === 1 ? 'day' : 'days'}`;
  return r.due_on === today ? 'Due today' : `Due ${day(r.due_on)}`;
}

export const amountWords = (r: Pick<Receivable, 'amount'>) => (r.amount == null ? 'Amount not set' : moneyFee(r.amount));

/** The one thing to do next on a fee or incentive (December 2026 rework: each row leads with it).
 *  sign_up: waiting for the client to sign up; first_rent: waiting for the first month's rent; claim: an incentive still to
 *  claim; invoice: owed with no invoice raised (not when the partner invoices); chase: past its due date; wait: invoiced
 *  or claimed and not due yet, so only Paid is left; done: paid or declined. */
export type MoneyStep = 'sign_up' | 'first_rent' | 'claim' | 'invoice' | 'chase' | 'wait' | 'done';

export function moneyStep(
  r: Pick<Receivable, 'kind' | 'status' | 'due_on'> & Pick<Partial<Receivable>, 'sign_up_on' | 'due_after' | 'first_rent_paid_on' | 'invoice_number'>,
  partnerInvoices = false, today = todayIso(),
): MoneyStep {
  if (!isOpen(r)) return 'done';
  if (awaitingSignUp(r, today)) return 'sign_up';
  if (r.due_after === 'first_rent' && !r.first_rent_paid_on) return 'first_rent';
  if (r.kind === 'incentive' && r.status === 'to_claim') return 'claim';
  if (r.status === 'due' && !r.invoice_number && !partnerInvoices) return 'invoice';
  if (overdueDays(r, today) !== null) return 'chase';
  return 'wait';
}

// ── New entries ────────────────────────────────────────────────────

export type ReceivableDraft = Omit<Receivable, 'id' | 'created_at' | 'updated_at' | 'created_by'> & { id?: string };

/** The letting fee for a placement: paid by the property's provider if it has one (at its usual fee, worked out from the rent
 *  if that is how they pay), else the landlord. A provider who pays once the first month's rent is in gets the date it is expected. */
export function lettingFeeFor(v: { applicantId: string; dealId: string | null; address: string | null; signUpOn: string | null; provider: Provider | null; rentPcm?: number | null }): ReceivableDraft {
  const fee = usualFee(v.provider?.rules);
  const from = dueRuleFor('letting_fee', v.provider).from ?? 'sign_up';
  const draft: ReceivableDraft = {
    kind: 'letting_fee', applicant_id: v.applicantId, deal_id: v.dealId, property_address: v.address,
    payer: v.provider ? v.provider.name : LANDLORD, provider_id: v.provider?.id ?? null,
    amount: fee ? feeFrom(fee.basis, fee.rate, v.rentPcm) : null, sign_up_on: v.signUpOn, due_on: null,
    claim_submitted_on: null, status: 'due', paid_on: null, notes: null,
    rent_pcm: v.rentPcm ?? null, fee_basis: fee?.basis ?? null, fee_rate: fee?.rate ?? null,
    due_after: from, first_rent_due_on: from === 'first_rent' ? firstRentExpected(v.signUpOn) : null, first_rent_paid_on: null,
  };
  return { ...draft, due_on: dueOn(draft, v.provider) };
}

/** Where a client was placed, for a new fee or incentive: the move-in (or the accepted offer, not signed up yet), its provider and its rent. */
export function placementOf(applicantId: string, deals: Deal[], properties: Property[], providers: Provider[]) {
  const placed = deals.find((d) => d.applicant_id === applicantId && d.status === 'moved_in') ?? deals.find((d) => d.applicant_id === applicantId && d.status === 'accepted') ?? null;
  const property = placed ? (placed.property_id ? properties.find((p) => p.id === placed.property_id) : undefined) ?? properties.find((p) => p.address_line === placed.address) ?? null : null;
  return {
    placed,
    // signed up once moved in; an accepted offer has not signed up yet (unless a move-in date is booked)
    base: { applicantId, dealId: placed?.id ?? null, address: placed?.address ?? null,
      signUpOn: placed?.move_in_on ?? (placed && placed.status !== 'moved_in' ? null : todayIso()) },
    provider: property ? providerFor(property, providers) : null,
    rentPcm: rentOf(property),
  };
}

/**
 * A council incentive for a placement. One that came with a client referred directly by a housing officer is owed
 * on sign up (nothing to claim); any other is still to be claimed, and falls due on the team's incentive rule.
 */
export function incentiveFor(v: { applicantId: string; dealId: string | null; address: string | null; signUpOn: string | null; council: string | null; fromOfficer?: boolean }): ReceivableDraft {
  const officer = v.fromOfficer === true;
  return {
    kind: 'incentive', applicant_id: v.applicantId, deal_id: v.dealId, property_address: v.address,
    payer: v.council ? `${v.council} council` : 'Council', provider_id: null, amount: null, sign_up_on: v.signUpOn,
    due_on: dueDate('incentive', v.signUpOn, null, officer), claim_submitted_on: null, status: officer ? 'due' : 'to_claim', paid_on: null,
    notes: null, due_after: 'sign_up',
  };
}

/** A line for the client's timeline: "Letting fee of £300 from Watermint, due 6 Nov". */
export function describe(r: Pick<Receivable, 'kind' | 'payer' | 'amount' | 'due_on'> & Pick<Partial<Receivable>, 'due_after' | 'first_rent_paid_on' | 'sign_up_on'>): string {
  const waits = r.due_after === 'first_rent' && !r.first_rent_paid_on;
  return `${KIND_LABEL[r.kind]}${r.amount != null ? ` of ${moneyFee(r.amount)}` : ''} from ${r.payer}${
    r.sign_up_on === null ? ', due once they sign up' : waits ? ', due once the first month\'s rent is paid' : r.due_on ? `, due ${day(r.due_on)}` : ''}`;
}

/** What the timeline says when one is marked paid. moneyIn.ts looks for the same words. */
export const paidLine = (r: Pick<Receivable, 'kind' | 'payer' | 'amount'>) => `${KIND_LABEL[r.kind]}${r.amount != null ? ` of ${moneyFee(r.amount)}` : ''} from ${r.payer} paid`;

/** The WhatsApp message chasing a provider for a letting fee, from the team's wording. */
export function feeChaseText(r: Receivable, provider: Pick<Provider, 'name' | 'contact_first_name'>, client: Pick<Applicant, 'full_name'>, myName: string | null,
  template = activeSettings().feeChaseMessage): string {
  const vars: Record<string, string> = {
    provider_first_name: provider.contact_first_name?.trim() || provider.name,
    amount: r.amount != null ? moneyFee(r.amount) : 'the agreed amount',
    client_first_name: client.full_name.trim().split(/\s+/)[0] ?? '',
    property_address: r.property_address ?? 'the property',
    due_date: r.due_on ? day(r.due_on) : 'the agreed date',
    my_name: myName ?? '',
  };
  return fillTemplate(template, vars).trim();
}

// ── Potential: fees that could come in ─────────────────────────────

/** How far a deal must have got to count as potential income: a viewing booked or further. Sent and interested do not count. */
export const POTENTIAL_STEPS: DealStatus[] = ['viewing', 'viewed', 'offered', 'accepted'];

export interface Potential {
  deal: Deal;
  property: Property | null;
  provider: Provider | null;
  payer: string;
  rent: number | null;
  basis: FeeBasis | null;
  rate: number | null;
  /** null when the fee is not known (no usual fee for the payer, or no rent to work it out from) */
  amount: number | null;
}

/**
 * The letting fees that could come in from clients with a viewing booked or
 * further (viewed, an offer made or accepted). Several clients can be booked
 * to view the same property, and each of them counts. Each client counts once,
 * at their furthest deal, as they only move in once. Properties already let or
 * withdrawn, and deals that already have a fee on Finances, are left out.
 * Furthest along first.
 */
export function potentials(deals: Deal[], receivables: Array<Pick<Receivable, 'kind' | 'deal_id' | 'applicant_id' | 'status'>>, properties: Property[], providers: Provider[]): Potential[] {
  const billedDeals = new Set(receivables.filter((r) => r.kind === 'letting_fee' && r.deal_id).map((r) => r.deal_id));
  // a fee added by hand with no deal still means that client is placed
  const billedClients = new Set(receivables.filter((r) => r.kind === 'letting_fee' && !r.deal_id && isOpen(r)).map((r) => r.applicant_id));
  const step = (s: DealStatus) => POTENTIAL_STEPS.indexOf(s);
  const live = deals
    .filter((d) => step(d.status) >= 0 && !billedDeals.has(d.id) && !billedClients.has(d.applicant_id))
    .sort((a, b) => step(b.status) - step(a.status) || b.updated_at.localeCompare(a.updated_at));
  const placeOf = (d: Pick<Deal, 'property_id' | 'address'>) => d.property_id ?? d.address.trim().toLowerCase();
  const let_ = new Set<string>(deals.filter((d) => d.status === 'moved_in').map(placeOf));
  const clients = new Set<string>();
  const out: Potential[] = [];
  for (const d of live) {
    if (clients.has(d.applicant_id) || let_.has(placeOf(d))) continue;
    const property = (d.property_id ? properties.find((p) => p.id === d.property_id) : undefined) ?? properties.find((p) => p.address_line === d.address) ?? null;
    if (property?.status === 'withdrawn' || property?.status === 'let') continue; // nothing to come from it
    clients.add(d.applicant_id);
    const provider = property ? providerFor(property, providers) : null;
    const rent = rentOf(property);
    const fee = usualFee(provider?.rules);
    out.push({
      deal: d, property, provider, payer: provider?.name ?? LANDLORD, rent,
      basis: fee?.basis ?? null, rate: fee?.rate ?? null, amount: fee ? feeFrom(fee.basis, fee.rate, rent) : null,
    });
  }
  return out;
}

export interface PotentialTotals { total: number; count: number; unpriced: number; likely: number; likelyCount: number }

/** The sum of potential fees (a viewing booked or further); "likely" is an offer made or accepted. */
export function potentialTotals(list: Potential[]): PotentialTotals {
  const t: PotentialTotals = { total: 0, count: 0, unpriced: 0, likely: 0, likelyCount: 0 };
  for (const p of list) {
    t.count += 1;
    if (p.amount == null) t.unpriced += 1;
    t.total += p.amount ?? 0;
    if (p.deal.status === 'offered' || p.deal.status === 'accepted') { t.likely += p.amount ?? 0; t.likelyCount += 1; }
  }
  return t;
}

// ── Ghost total: the whole pipeline, as if it all came in ──────────

export interface GhostTotal {
  total: number;
  /** still owed for clients who have moved in (letting fees and incentives) */
  owed: number;
  /** offers made or accepted */
  likely: number;
  /** viewings booked or viewed */
  viewings: number;
  /** fees in the pipeline that cannot be worked out (no usual fee, or no rent), plus owed items with no amount */
  unknown: number;
}

/**
 * Everything that could come in if the whole pipeline came good: what is
 * owed now, plus a fee for every client with a viewing booked or further
 * (properties only sent do not count). Not money in the bank, which is why it
 * is a "ghost": a headline for the size of the pipeline. Paid money is not in it.
 */
export function ghostTotal(receivables: Receivable[], pipeline: Potential[], today = todayIso()): GhostTotal {
  const t = totals(receivables, today);
  // waiting for a sign-up: an offer accepted, so it counts with the offers until they sign
  const g: GhostTotal = { total: 0, owed: t.owed, likely: t.signing, viewings: 0, unknown: t.unpriced + t.signingUnpriced };
  for (const p of pipeline) {
    if (!POTENTIAL_STEPS.includes(p.deal.status)) continue;
    if (p.amount == null) { g.unknown += 1; continue; }
    if (p.deal.status === 'offered' || p.deal.status === 'accepted') g.likely += p.amount;
    else g.viewings += p.amount;
  }
  g.total = pence(g.owed + g.likely + g.viewings);
  return g;
}

// ── By month ───────────────────────────────────────────────────────

export interface MonthTotal { month: string; label: string; paid: number; owed: number; current: boolean }

const monthOf = (iso: string) => iso.slice(0, 7);
function shiftMonth(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Paid in each month (by the day it was paid) and still owed (by the month it falls due), from `back` months ago to `ahead` months on. */
export function byMonth(list: Receivable[], today = todayIso(), back = 5, ahead = 2): MonthTotal[] {
  const now = monthOf(today);
  const months = Array.from({ length: back + ahead + 1 }, (_, i) => shiftMonth(now, i - back));
  const rows = new Map<string, MonthTotal>(months.map((m) => [m, { month: m, label: monthName(m, true), paid: 0, owed: 0, current: m === now }]));
  for (const r of list) {
    const amount = r.amount ?? 0;
    if (r.status === 'paid' && r.paid_on) { const row = rows.get(monthOf(r.paid_on)); if (row) row.paid += amount; }
    else if (isOpen(r) && r.due_on) { const row = rows.get(monthOf(r.due_on)); if (row) row.owed += amount; }
  }
  return months.map((m) => rows.get(m)!);
}

// ── Calendar ───────────────────────────────────────────────────────

export type MoneyEventKind = 'due' | 'first_rent' | 'paid';
export interface MoneyEvent { day: string; kind: MoneyEventKind; r: Receivable; late: boolean }

/** The dates that matter, soonest first: when each fee is due, when a first month's rent is expected, and when money came in. */
export function moneyEvents(list: Receivable[], today = todayIso()): MoneyEvent[] {
  const out: MoneyEvent[] = [];
  for (const r of list) {
    if (r.status === 'paid') { if (r.paid_on) out.push({ day: r.paid_on, kind: 'paid', r, late: false }); continue; }
    if (!isOpen(r)) continue;
    if (awaitingFirstRent(r) && r.first_rent_due_on) out.push({ day: r.first_rent_due_on, kind: 'first_rent', r, late: firstRentLate(r, today) !== null });
    if (r.due_on) out.push({ day: r.due_on, kind: 'due', r, late: overdueDays(r, today) !== null });
  }
  const order: Record<MoneyEventKind, number> = { first_rent: 0, due: 1, paid: 2 };
  return out.sort((a, b) => a.day.localeCompare(b.day) || order[a.kind] - order[b.kind]);
}

/** A month as calendar weeks, Monday first: each week is 7 days (YYYY-MM-DD), null outside the month. */
export function monthGrid(ym: string): Array<Array<string | null>> {
  const [y, m] = ym.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // Monday = 0
  const cells: Array<string | null> = [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}
export const nextMonth = (ym: string, n = 1) => shiftMonth(ym, n);

/** What a calendar entry says: "Letting fee £288.46 due from Watermint", "First rent due for [client] (Watermint fee follows)". */
export function eventTitle(e: MoneyEvent, clientFirstName: string | null): string {
  const who = clientFirstName ? ` (${clientFirstName})` : '';
  const amount = e.r.amount != null ? ` ${moneyFee(e.r.amount)}` : '';
  if (e.kind === 'first_rent') return `First month's rent due${who}: ${e.r.payer} fee follows`;
  if (e.kind === 'paid') return `${KIND_LABEL[e.r.kind]}${amount} paid by ${e.r.payer}${who}`;
  return `${KIND_LABEL[e.r.kind]}${amount} due from ${e.r.payer}${who}${awaitingFirstRent(e.r) ? ', once the first rent is in' : ''}`;
}

export interface CalendarEntry { uid: string; day: string; title: string; details: string }

/** Lines for a phone's calendar, from the dates still to come (and any late ones). */
export function calendarEntries(events: MoneyEvent[], firstNameOf: (applicantId: string) => string | null): CalendarEntry[] {
  return events.filter((e) => e.kind !== 'paid').map((e) => ({
    uid: `${e.r.id}-${e.kind}@keelcrm`,
    day: e.day,
    title: eventTitle(e, firstNameOf(e.r.applicant_id)),
    details: [e.r.property_address, e.kind === 'first_rent' ? 'Mark the first rent paid in Keel, Finances, and the fee falls due.' : e.r.invoice_number ? `Invoice ${e.r.invoice_number}` : null]
      .filter(Boolean).join('\n'),
  }));
}

const icsEscape = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsDay = (iso: string) => iso.replace(/-/g, '');

/** Long lines are folded at 75 bytes, as calendar files require. */
function fold(line: string): string {
  const enc = new TextEncoder();
  const parts: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > (parts.length ? 74 : 75)) { parts.push(cur); cur = ''; bytes = 0; }
    cur += ch; bytes += b;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

/** A calendar file (.ics) of all-day entries, each with a reminder at 9am on the day. Opens in Apple, Google and Outlook calendars. */
export function icsFile(entries: CalendarEntry[], stamp = new Date()): string {
  const now = `${stamp.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Keel Lettings//Keel CRM//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const e of entries) {
    lines.push(
      'BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${now}`, `DTSTART;VALUE=DATE:${icsDay(e.day)}`, `DTEND;VALUE=DATE:${icsDay(addRule(e.day, { n: 1, unit: 'days' }))}`,
      `SUMMARY:${icsEscape(e.title)}`, ...(e.details ? [`DESCRIPTION:${icsEscape(e.details)}`] : []), 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(e.title)}`, 'TRIGGER;RELATED=START:PT9H', 'END:VALARM', 'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

// ── For the accountant ─────────────────────────────────────────────

/** A span of days, both ends included (YYYY-MM-DD). */
export interface Period { key: string; label: string; from: string; to: string }

const lastDayOf = (ym: string) => { const [y, m] = ym.split('-').map(Number); return isoDay(new Date(y, m, 0)); };

/** The periods an accountant asks for: UK tax years (6 April to 5 April), months, or everything. This tax year first. */
export function periods(today = todayIso()): Period[] {
  const [y, m, d] = today.split('-').map(Number);
  const start = m > 4 || (m === 4 && d >= 6) ? y : y - 1;
  const taxYear = (s: number): Period => ({ key: `tax-${s}`, label: `${s} to ${s + 1} tax year`, from: `${s}-04-06`, to: `${s + 1}-04-05` });
  const month = (ym: string, label: string): Period => ({ key: `month-${ym}`, label, from: `${ym}-01`, to: lastDayOf(ym) });
  const now = today.slice(0, 7);
  return [
    taxYear(start), taxYear(start - 1),
    month(now, `This month (${monthName(now)})`), month(shiftMonth(now, -1), `Last month (${monthName(shiftMonth(now, -1))})`),
    { key: 'all', label: 'Everything', from: '0000-01-01', to: '9999-12-31' },
  ];
}

/** The day that puts a fee in a period: when it was paid, else when it falls due, else when they signed up. */
export const periodDay = (r: Receivable) => r.paid_on ?? r.due_on ?? r.sign_up_on ?? r.created_at.slice(0, 10);

export const csvCell = (v: string | number | null | undefined) => {
  if (v == null) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * Letting fees and incentives in a period as a spreadsheet (CSV, which Excel and Numbers open), one row each, oldest
 * first, with the totals paid and still owed underneath. Amounts are plain numbers so they add up in Excel.
 */
export function financesCsv(list: Receivable[], period: Pick<Period, 'from' | 'to'>, clientName: (applicantId: string) => string): string {
  const rows = list.filter((r) => { const day = periodDay(r); return day >= period.from && day <= period.to; })
    .sort((a, b) => periodDay(a).localeCompare(periodDay(b)));
  const sum = (xs: Receivable[]) => xs.reduce((s, r) => s + (r.amount ?? 0), 0).toFixed(2);
  const lines: Array<Array<string | number | null>> = [
    ['Date', 'Invoice', 'Type', 'From', 'Client', 'Property', 'Amount', 'Status', 'Paid on', 'Due on', 'Signed up', 'How it was worked out', 'Notes'],
    ...rows.map((r) => [
      periodDay(r), r.invoice_number ?? '', KIND_LABEL[r.kind], r.payer, clientName(r.applicant_id), r.property_address ?? '',
      r.amount != null ? r.amount.toFixed(2) : '', STATUS_LABEL[r.status], r.paid_on ?? '', r.due_on ?? '', r.sign_up_on ?? '', basisWords(r) ?? '', r.notes ?? '',
    ]),
    [],
    ['', '', '', '', '', 'Total paid', sum(rows.filter((r) => r.status === 'paid'))],
    ['', '', '', '', '', 'Total still owed', sum(rows.filter(isOpen))],
  ];
  return `﻿${lines.map((l) => l.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
