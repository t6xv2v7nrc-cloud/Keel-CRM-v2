// Checks for the refinement spec of 21 November 2026: the shared rate exemption, out of borough for temporary
// accommodation and affordability first, rents that follow the LHA, the new tier conditions, invoice numbers and the
// Invoiced status, the placement sign-up, message placeholders, targets that agree, focus boroughs from stock, the
// limit on UC alone following the LHA, not ready, and WhatsApp outreach.
// Run with: npx tsx scripts/test-refinement.ts
import { rateOf, sarSuggestion } from '../src/lib/clientProfile';
import { matchesForApplicant, ruledMatch } from '../src/lib/matchRules';
import type { RuleProperty } from '../src/lib/matchRules';
import { lhaLooksRounded, monthlyToWeekly, rateFor } from '../src/lib/lha';
import { ruleRent } from '../src/lib/requests';
import { computeTier, setIncentiveCouncils } from '../src/lib/tiering';
import { DEFAULT_SETTINGS, setActiveSettings, SUGGESTED_TIER_LOGIC } from '../src/lib/settings';
import { invoiceNumber, invoiceMessage, nextInvoiceAtLeast } from '../src/lib/invoice';
import { statusOnInvoice } from '../src/lib/money';
import { feeTypeFrom, placementToDo } from '../src/lib/placements';
import type { PlacementView } from '../src/lib/placements';
import { clientMessage, viewingMessage } from '../src/lib/whatsapp';
import { fillTemplate } from '../src/lib/template';
import { targetClashes, targetsFromMonth } from '../src/lib/targets';
import { stockBoroughs } from '../src/lib/councils';
import { outreachLostDue, outreachOf, readOutreachPaste } from '../src/lib/outreach';
import type { Applicant, Provider, Receivable } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};
setActiveSettings({ ...DEFAULT_SETTINGS, showPossibleMatches: true });
const today = '2026-11-21';
let id = 0;
const client = (p: Partial<Applicant>): Applicant => ({
  id: `a${++id}`, full_name: 'Eric Sample', phone: '07700900111', email: null, date_of_birth: '1998-03-01', adults: 1, children: 0,
  benefit_type: null, referring_borough: null, source: 'website', referred_by: null, stage: 'referred',
  budget_pcm: null, lha_band: null, requirements: null, notes: 'Islington please', on_uc: true, pip: false, lcwra: false,
  council_registered: true, work_status: 'not_working', household_type: 'single', urgency: null, council: 'Islington',
  officer_name: null, officer_email: null, officer_phone: null, housing_situation: null, consent: true,
  tier: null, created_at: '2026-10-01', updated_at: '2026-10-01', postcode_area: null, age_band: null, benefit_cap: 'not_capped',
  bedrooms_needed: null, max_top_up: null, anchor: null, anchor_postcode: null, max_travel_mins: null, female_only: null,
  sar_exempt: null, sar_exempt_reason: null, ...p,
});
let pid = 0;
const owl1 = rateFor('Outer West London', 1)!;
const property = (p: Partial<RuleProperty>): RuleProperty => ({
  id: `p${++pid}`, address_line: `${pid} Hewens Road, Hillingdon UB4 8JN`, postcode: 'UB4 8JN', area: null, borough: 'Hillingdon', property_type: 'Studio', bedrooms: 0,
  rent_pcm: Math.floor(owl1 - 3), rent_text: null, furnished: null, notes: null, lha_area: null, accommodation_type: 'self_contained', suitable_for: [],
  created_at: '2026-11-18T10:00:00Z', availability_confirmed_at: '2026-11-20T10:00:00Z', ...p,
});

// ── 1: exempt from the shared rate ──
const eric = client({ housing_situation: 'Hostel', notes: 'Hostel for 5 months, has a letter saying they are exempt. Anywhere in London' });
check('1: under 35 and not marked: the shared rate', rateOf(client({}), today).size.value === 'shared');
check('1: marked exempt: the 1 bed rate', (() => { const f = rateOf(client({ sar_exempt: true, sar_exempt_reason: 'hostel' }), today); return f.size.value === 1 && f.rateType.value === 'sar_exempt'; })());
check('1: marked not exempt: notes do not override it', rateOf(client({ sar_exempt: false, notes: 'care leaver, exemption letter' }), today).size.value === 'shared');
check('1: a hostel is suggested, never marked', sarSuggestion(eric)?.reason === 'hostel' && eric.sar_exempt === null);
check('1: no suggestion on PIP, or before 0039', sarSuggestion({ ...eric, pip: true }) === null
  && sarSuggestion(Object.fromEntries(Object.entries(eric).filter(([k]) => k !== 'sar_exempt')) as Applicant) === null);
const hewens = property({});
check('1: exempt, a studio at the 1 bed LHA matches', !!ruledMatch(hewens, { ...eric, sar_exempt: true, sar_exempt_reason: 'hostel' }, { today }).match);
check('1: not exempt, over the shared rate it is hidden', ruledMatch(hewens, { ...eric, sar_exempt: false }, { today }).hidden === 'over_lha');

// ── 2: temporary accommodation and the order of the list ──
const temp = client({ id: 'temp', sar_exempt: true, sar_exempt_reason: 'hostel', urgency: 'temp_accommodation', notes: 'Islington please' });
const settled = client({ id: 'settled', sar_exempt: true, sar_exempt_reason: 'hostel', notes: 'Islington please' });
check('2: in temporary accommodation, out of borough is shown, marked', (() => {
  const m = ruledMatch(property({}), temp, { today }).match;
  return !!m && m.cautions.some((c) => /shown as they are in temporary accommodation/.test(c));
})());
check('2: not in temporary accommodation, it is not', !ruledMatch(property({}), settled, { today }).match);
check('2: "Islington only" keeps them to it', !ruledMatch(property({}), client({ urgency: 'temp_accommodation', sar_exempt: true, notes: 'Islington only' }), { today }).match);
check('2: affordable first, then the rest', (() => {
  // in an area they want, with LCWRA so the limit on UC alone does not hide the one over their LHA; the dearer one first
  const local = client({ id: 'local', sar_exempt: true, sar_exempt_reason: 'hostel', lcwra: true, council: 'Hillingdon', notes: 'Hillingdon please' });
  const list = matchesForApplicant(local, [property({ rent_pcm: Math.round(owl1 + 60), id: 'over' }), property({ id: 'fits' })], { today, showOverLha: true });
  return list.length === 2 && list[0].property.id === 'fits' && list[0].match.order[0] === 0 && list[1].match.order[0] === 1;
})(), JSON.stringify(matchesForApplicant(client({ id: 'local2', sar_exempt: true, lcwra: true, council: 'Hillingdon', notes: 'Hillingdon please' }),
  [property({ rent_pcm: Math.round(owl1 + 60), id: 'over' }), property({ id: 'fits' })], { today, showOverLha: true }).map((l) => [l.property.id, l.match.order])));

// ── 3: rents follow the LHA ──
const ampm = { tag: 'AMPM', rules: { rent_follows_lha: true, max_rent: 1070 } } as unknown as Provider;
const rr = ruleRent(ampm, { address_line: 'Hewens Road', postcode: 'UB4 8JN', property_type: 'Studio', bedrooms: 0, rent_pcm: 1070, rent_text: null });
check('3: the lower of the cap and the 1 bed LHA', rr?.rent === Math.min(1070, owl1) && rr?.brma === 'Outer West London', JSON.stringify(rr));
check('3: the cap wins when it is lower', ruleRent({ ...ampm, rules: { rent_follows_lha: true, max_rent: 900 } } as unknown as Provider,
  { address_line: 'x', postcode: 'UB4 8JN', property_type: 'Studio', bedrooms: 0, rent_pcm: 1070, rent_text: null })?.rent === Math.min(900, owl1));
check('3: rule off, nothing changes', ruleRent({ ...ampm, rules: { max_rent: 1070 } } as unknown as Provider,
  { address_line: 'x', postcode: 'UB4 8JN', property_type: 'Studio', bedrooms: 0, rent_pcm: 1070, rent_text: null }) === null);
check('3: £997.27 a month is £230.14 a week', monthlyToWeekly(997.27) === 230.14);
const areas = (f: (i: number) => number) => Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`Area ${i}`, [500, f(i), 1200, 1400, 1700]]));
check('3: whole pounds everywhere looks rounded', lhaLooksRounded(areas((i) => 1000 + i)));
check('3: pennies, as gov.uk gives them, do not', !lhaLooksRounded(areas((i) => 997.27 + i)));

// ── 4: tiers ──
const logic = SUGGESTED_TIER_LOGIC;
setIncentiveCouncils(['Harrow']);
const t = (p: Record<string, unknown>) => computeTier({ household_type: 'single', on_uc: true, ...p }, logic);
check('4: an officer referral is tier 1', t({ officer_email: 'a.officer@harrow.gov.uk', date_of_birth: '1999-01-01' }) === 1);
check('4: an incentive possible from their council is tier 1', t({ council: 'Harrow', date_of_birth: '1999-01-01' }) === 1);
check('4: 35 or over on UC is tier 2', t({ date_of_birth: '1980-01-01', council: 'Brent' }) === 2);
check('4: exempt from the shared rate is tier 2', t({ sar_exempt: true, date_of_birth: '1999-01-01', council: 'Brent' }) === 2);
check('4: under 35 on UC, shared rate, is tier 3', t({ date_of_birth: '1999-01-01', council: 'Brent' }) === 3);
check('4: families have their own tier', t({ household_type: 'family', children: 2, council: 'Brent' }) === 4);
check('4: five tiers, a Tier 4 among them', logic.tiers.length === 5);
setIncentiveCouncils([]);

// ── 5: invoices, Invoiced, sign-up ──
check('5: numbers pad to 4: KL-INV- and 105 is KL-INV-0105', invoiceNumber('KL-INV-', 105) === 'KL-INV-0105');
check('5: never a number already used', nextInvoiceAtLeast('KL-INV-', 1, ['KL-INV-0102', 'KL-INV-0104', 'KEEL-0300']) === 105
  && nextInvoiceAtLeast('KL-INV-', 105, ['KL-INV-0102']) === 105 && nextInvoiceAtLeast('KL-INV-', 105, ['KL-INV-0110']) === 111);
check('5: raising one: Due to Invoiced, To claim to Claim submitted, Paid stays', statusOnInvoice({ status: 'due' })?.status === 'invoiced'
  && statusOnInvoice({ status: 'to_claim' })?.status === 'submitted' && statusOnInvoice({ status: 'paid' }) === null);
const rec = (p: Partial<Receivable>) => ({ id: 'r', kind: 'incentive', amount: 2000, status: 'due', payer: 'Islington council', ...p }) as Receivable;
const view = (p: Partial<PlacementView>): PlacementView => ({ deal: { id: 'd', applicant_id: 'a', address: 'Hewens Road' } as PlacementView['deal'], placement: null, partner: null, incentive: null, fee: null, keelShare: null, keelIncome: null, flags: [], ...p });
check('5: a new placement with an incentive asks for everything', placementToDo(view({ incentive: rec({}) })).join() === "the partner,how Keel is paid,who it is split with and Keel's share,who invoices the council,the split in writing");
check('5: filled in, nothing is left', placementToDo(view({ incentive: rec({}), placement: { provider_id: 'p', fee_type: 'incentive', keel_share_pct: 50, invoiced_by: 'keel', split_agreed_in_writing: true } as PlacementView['placement'] })).length === 0);
check('5: a fee alone does not ask about a split', placementToDo(view({ fee: rec({ kind: 'letting_fee' }), placement: { provider_id: 'p', fee_type: 'week_rent' } as PlacementView['placement'] })).length === 0);
check('5: how Keel is paid, from Finances', feeTypeFrom({ fee: rec({}), incentive: rec({}) }) === 'mixed' && feeTypeFrom({ fee: null, incentive: rec({}) }) === 'incentive' && feeTypeFrom({ fee: null, incentive: null }) === null);

// ── 6: placeholders, targets, focus boroughs, UC alone, not ready ──
check('6: {first name} and {first_name} both fill in', clientMessage('Lubna Begum', [], null, 'Hi {first name} and {first_name}, {My_Name}') === 'Hi Lubna and Lubna,');
check('6: so do {client first name} and { my name }', fillTemplate('{client first name} / { my name } / {nope}', { client_first_name: 'Lubna', my_name: 'Ridwan' }) === 'Lubna / Ridwan / {nope}');
check('6: {old when} is not taken for {when}', viewingMessage('{old_when} to {when}', { clientName: 'A B', address: 'x', when: 'Mon', oldWhen: 'Sun', myName: null }) === 'Sun to Mon');
check('6: the invoice wording takes either too', invoiceMessage(rec({ invoice_number: 'KL-INV-0105', kind: 'letting_fee' }), { provider: { name: 'AmPm', contact_first_name: 'Akash' }, client: null, myName: null, template: 'Salam {provider first name}, {invoice_number}' }) === 'Salam Akash, KL-INV-0105');
const clash = targetClashes({ week: { placements: 5, fees: 0 }, month: { placements: 25, fees: 0 }, year: { placements: 0, fees: 0 } }, { placementsMin: 6, placementsMax: 8, withIncentive: 4 });
check('6: 5 a week, 25 a month, a goal of 6 to 8 and no year: said', clash.length === 2 && clash.some((c) => /month's goal on Weekly numbers is 6 to 8/.test(c)) && clash.some((c) => /no year target/.test(c)), JSON.stringify(clash));
check('6: 2 a week, 8 a month, 96 a year: nothing to say', targetClashes({ week: { placements: 2, fees: 0 }, month: { placements: 8, fees: 0 }, year: { placements: 96, fees: 0 } }, { placementsMin: 6, placementsMax: 8, withIncentive: 4 }).length === 0);
check('6: the week and year from the month', (() => { const x = targetsFromMonth({ week: { placements: 5, fees: 0 }, month: { placements: 8, fees: 6000 }, year: { placements: 0, fees: 0 } }); return x.week.placements === 2 && x.year.placements === 96 && x.year.fees === 72000 && x.week.fees === 1400; })());
const stock = stockBoroughs([
  { status: 'void', postcode: 'W7 1AA', address_line: 'a' }, { status: 'void', postcode: 'W5 1AA', address_line: 'b' }, { status: 'void', borough: 'Brent', address_line: 'c' },
  { status: 'let', postcode: 'W7 2AA', address_line: 'd' }, { status: 'void', postcode: 'HA1 1AA', address_line: 'e' }, { status: 'void', postcode: 'ME14 1AA', address_line: 'f' },
], ['Harrow']);
check('6: focus suggestions from available stock, most first, not focus already, London only', stock.map((x) => `${x.borough}:${x.count}`).join() === 'Ealing:2,Brent:1', JSON.stringify(stock));
const ucOnly = client({ id: 'uc', date_of_birth: '1980-01-01', notes: 'Hillingdon please' });
const over = property({ property_type: '1 bed', bedrooms: 1, rent_pcm: Math.round(owl1 + 40) });
check('6: UC alone, over their LHA is never shown, even with Show over LHA', ruledMatch(over, ucOnly, { today, showOverLha: true }).hidden === 'over_lha'
  && /on UC alone/.test(ruledMatch(over, ucOnly, { today, showOverLha: true }).why ?? ''));
check('6: with PIP it shows, marked red', (() => { const m = ruledMatch(over, { ...ucOnly, id: 'pip', pip: true }, { today, showOverLha: true }).match; return !!m && m.warnings.some((w) => w.tone === 'red' && /over/.test(w.words)); })());
check('6: UC alone, at their LHA above £1,100 is fine', ruledMatch(property({ property_type: '1 bed', bedrooms: 1, rent_pcm: Math.floor(owl1) }), ucOnly, { today }).match !== null || owl1 <= 1100);
check('6: the fixed figure still works when chosen', (() => {
  setActiveSettings({ ...DEFAULT_SETTINGS, showPossibleMatches: true, ucOnlyCapFollowsLha: false, ucOnlyRentCap: 900 });
  const hidden = !ruledMatch(property({ property_type: '1 bed', bedrooms: 1, rent_pcm: 950, id: 'fixed' }), { ...ucOnly, id: 'uc2' }, { today }).match;
  setActiveSettings({ ...DEFAULT_SETTINGS, showPossibleMatches: true });
  return hidden;
})());
check('6: not ready carries a red warning', (() => { const m = ruledMatch(property({ not_ready_at: '2026-11-21T09:00:00Z', not_ready_note: 'damp' }), { ...eric, id: 'nr', sar_exempt: true }, { today }).match; return !!m && m.warnings[0]?.tone === 'red' && m.warnings[0].words === 'Not ready to send: damp'; })());

// ── 7: outreach ──
const now = new Date('2026-11-21T10:00:00Z');
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
check('7: messaged 2 days ago reads Messaged', outreachOf({ outreach_status: 'sent', last_outreach_at: ago(2), last_inbound_at: null }, 3, now)?.status === 'sent');
check('7: after 3 days with nothing back, No reply', outreachOf({ outreach_status: 'sent', last_outreach_at: ago(4), last_inbound_at: null }, 3, now)?.status === 'no_reply');
check('7: a message from them since is a reply', outreachOf({ outreach_status: 'no_reply', last_outreach_at: ago(4), last_inbound_at: ago(1) }, 3, now)?.status === 'replied');
check('7: never messaged, nothing to show', outreachOf({ outreach_status: null, last_outreach_at: null, last_inbound_at: null }, 3, now) === null);
const quiet = client({ id: 'q1', full_name: 'Quiet One', outreach_status: 'sent', last_outreach_at: ago(8) });
const rules = { noReplyDays: 3, lostAfterDays: 7 };
const due = outreachLostDue([
  quiet,
  client({ id: 'q2', outreach_status: 'sent', last_outreach_at: ago(5) }),                           // not long enough
  client({ id: 'q3', outreach_status: 'replied', last_outreach_at: ago(9) }),                        // answered
  client({ id: 'q4', outreach_status: 'sent', last_outreach_at: ago(9), iced_at: ago(3), iced_until: null }), // on ice
  client({ id: 'q5', outreach_status: 'sent', last_outreach_at: ago(9) }),                           // viewing booked
  client({ id: 'q6', outreach_status: 'sent', last_outreach_at: ago(9) }),                           // a note since
  client({ id: 'q7', outreach_status: 'sent', last_outreach_at: ago(9), stage: 'placed' }),          // housed
  client({ id: 'q8', outreach_status: 'not_on_whatsapp', last_outreach_at: ago(9) }),                // not on WhatsApp
], [{ applicant_id: 'q5', status: 'viewing' }], [{ entity_id: 'q6', kind: 'contact', created_at: ago(2) }], rules, now);
check('7: only the one with no reply that long, and nothing since, moves to Lost', due.map((d) => d.id).join() === 'q1', JSON.stringify(due.map((d) => d.id)));
check('7: with a line for their timeline', /^Stage referred → lost \(no reply to WhatsApp sent 13 Nov 2026, 8 days ago\)$/.test(due[0]?.body ?? ''), due[0]?.body);
check('7: off at 0 days', outreachLostDue([quiet], [], [], { noReplyDays: 3, lostAfterDays: 0 }, now).length === 0);
const people = [client({ id: 'p1', full_name: 'Lubna Begum', phone: '07700 900123' }), client({ id: 'p2', full_name: 'Sam Ali', phone: null }),
  client({ id: 'p3', full_name: 'Sam Ali', phone: '07700 900999' }), client({ id: 'p4', full_name: 'Grace Okafor', phone: null })];
const pasted = readOutreachPaste('+44 7700 900123\nSam Ali\nGrace Okafor - no reply\nNobody Here\n\n07700900999 Sam Ali', people);
check('7: pasted lines match by number, else name; two Sam Alis by name alone are not guessed', pasted.matched.join() === 'p1,p4,p3' && pasted.unmatched.join('|') === 'Sam Ali|Nobody Here', JSON.stringify(pasted));

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nAll refinement checks pass');
