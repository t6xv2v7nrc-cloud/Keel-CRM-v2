// Checks for the Bin's words (December 2026 revamp): what each kind of item is called, how sure the read was, the
// reading steps, why Keel thinks it is the same person, and pasted words read as an enquiry or any other message.
// Run with: npx tsx scripts/test-bin.ts
import { DOC_TYPES } from '../src/types/extraction';
import { BIN_STEPS, confidenceWords, docTypeWords, matchReasonWords, readPastedText, stepsDone } from '../src/lib/binWords';

import { binTwins, clientMatches, holdBack, isSureMatch } from '../src/lib/binDuplicates';
import type { BinLike } from '../src/lib/binDuplicates';
import { enquiryKind, enquirySummary } from '../src/lib/enquiryKind';
import type { Applicant } from '../src/lib/types';
import { assigneeFor, sourceGroup, sourceOf, sourceWords } from '../src/lib/newClient';
import type { Extraction } from '../src/types/extraction';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};

// ── kinds ─────────────────────────────────────────────────────────
check('every kind has words, none with underscores', DOC_TYPES.every((t) => docTypeWords(t).label && !docTypeWords(t).label.includes('_')));
check('a referral is a Referral', docTypeWords('applicant_referral').label === 'Referral');
check('an old or odd kind reads as not sure', docTypeWords('referral').label === 'Not sure what this is' && docTypeWords(null).label === 'Not sure what this is');
check('no em dashes in the words', DOC_TYPES.every((t) => !docTypeWords(t).label.includes('\u2014')));

// ── how sure ──────────────────────────────────────────────────────
check('0.9 is read clearly', confidenceWords(0.9).tone === 'sure' && confidenceWords(0.9).label === 'Read clearly');
check('0.8 is read clearly (the edge)', confidenceWords(0.8).tone === 'sure');
check('0.6 asks to check', confidenceWords(0.6).tone === 'check');
check('0.3 is not sure', confidenceWords(0.3).tone === 'unsure');
check('no number is not sure', confidenceWords(undefined).tone === 'unsure' && confidenceWords(Number.NaN).tone === 'unsure');

// ── steps ─────────────────────────────────────────────────────────
check('four steps', BIN_STEPS.length === 4);
check('nothing done at the start', stepsDone(0) === 0);
check('half way through reading', Math.abs(stepsDone(1, 0.5) - 1.5 / 4) < 1e-9);
check('never past the end', stepsDone(9, 3) === 1 && stepsDone(4, 0.5) === 1);
check('never before the start', stepsDone(-2, -1) === 0);

// ── same person ───────────────────────────────────────────────────
check('phone match', matchReasonWords('phone match') === 'the same phone number');
check('postcode match', matchReasonWords('postcode match') === 'the same postcode');
check('a similar name', matchReasonWords('name 0.62') === 'a similar name');
check('a similar name in the same borough', matchReasonWords('name 0.82 + borough') === 'a similar name in the same borough');
check('no reason', matchReasonWords(null) === 'it looks alike');

// ── pasted words ──────────────────────────────────────────────────
check('nothing pasted reads as nothing', readPastedText('   \n ') === null);
const enquiry = readPastedText('First Name: Omar\nLast Name: Sample\nEmail: omar@example.com\nPhone: 07700 900123\nMessage: Looking for a studio in Harrow, I am on UC.');
check('a website enquiry is read field by field', enquiry?.source === 'Website enquiry' && enquiry.extraction.applicant?.full_name === 'Omar Sample', enquiry?.extraction.applicant?.full_name);
const email = readPastedText('Hi Keel,\n\nPlease find a referral for Dan Sample, single man aged 40, on Universal Credit, needs a studio.\nPhone 07700 900456\n\nKind regards,\nKim, Croydon Council');
check('any other message is still read', email?.source === 'Pasted text' && !!email.extraction.transcription.includes('Dan Sample'));
check('its phone number is found', email?.extraction.applicant?.phone === '+447700900456', email?.extraction.applicant?.phone);

// ── the same person twice, or already a client (24 December 2026) ─────
const item = (id: string, at: string, a: Record<string, unknown>, raw = `words of ${id}, long enough to compare`): BinLike =>
  ({ id, created_at: at, raw_text: raw, extraction: { doc_type: 'applicant_referral', applicant: a } as unknown as Extraction, matches: null });
const twins = binTwins([
  item('b', '2026-12-24T10:05:00Z', { full_name: 'Example Person', phone: '07700 900123' }, 'The very same words, sent twice over'),
  item('a', '2026-12-24T10:00:00Z', { full_name: 'Example Person', phone: '+447700900123' }, 'The very same  words, sent twice over'),
  item('c', '2026-12-24T11:00:00Z', { full_name: 'Someone Else', phone: '07700 900999' }),
  item('d', '2026-12-24T12:00:00Z', { full_name: 'Quite Different', phone: '07700 900123' }),
]);
check('the later one is the repeat, and the words are the same', twins.get('b')?.repeat === true && twins.get('b')?.same === true && twins.get('b')?.otherId === 'a' && twins.get('a')?.repeat === false);
check('nobody else is caught, nor another name on one phone', !twins.has('c') && !twins.has('d'));
const clients = [
  { id: 'x', full_name: 'Example Person', phone: '+447700900123', email: null, stage: 'referred', council: 'Harrow' },
  { id: 'y', full_name: 'Name Twin', phone: null, email: 'twin@example.com', stage: 'lost', council: null },
] as unknown as Applicant[];
const by = (a: Record<string, unknown>) => clientMatches({ doc_type: 'applicant_referral', applicant: a } as unknown as Extraction, clients, null).applicant;
const phoneHit = by({ full_name: 'Example Person', phone: '07700900123' }), otherName = by({ full_name: 'Quite Different', phone: '07700900123' }), nameHit = by({ full_name: 'twin NAME' });
check('a client with that phone is found, surely', phoneHit[0]?.id === 'x' && isSureMatch(phoneHit[0]));
check('that phone under another name is only a maybe', otherName[0]?.id === 'x' && !isSureMatch(otherName[0]));
check('the same full name is only a maybe', nameHit[0]?.id === 'y' && !isSureMatch(nameHit[0]));
const hold = (p: Partial<Parameters<typeof holdBack>[0]>) => holdBack({ twin: undefined, matches: null, target: 'create', chosen: false, needsAge: false, needsName: false, ...p });
check('a new client with nobody like them goes', hold({}) === null);
check('a repeat waits', /sent twice/.test(hold({ twin: twins.get('b') }) ?? ''));
const sureHit = [{ id: 'c1', label: 'First Last', score: 0.97, reason: 'phone match' }];
check('a second record for someone sure to be a client is never made by Confirm several, even when chosen', !!hold({ matches: { applicant: sureHit, property: [] }, chosen: true }) && hold({ matches: { applicant: sureHit, property: [] }, chosen: true, target: 'c1' }) === null);
check('someone who may be a client already waits, until someone says', !!hold({ matches: { applicant: nameHit, property: [] } }) && hold({ matches: { applicant: nameHit, property: [] }, chosen: true }) === null);
check('no name or no age waits; a note does not', !!hold({ needsName: true }) && !!hold({ needsAge: true }) && hold({ target: 'note_only', needsName: true }) === null);

// ── who is writing ────────────────────────────────────────────────
check('a charity asking to work together', enquiryKind('We are a housing charity and would like to explore how we can partner. Our clients need homes.') === 'partner');
check('a client who mentions their support worker', enquiryKind('I am on PIP and my support worker said to contact you. I need a studio.') === 'client');
check('a support worker writing for one person', enquiryKind('I am a support worker at a charity. My client needs a one bed in Brent.') === 'client');
check('a landlord', enquiryKind('I am a landlord with a flat in Ealing') === 'landlord');
check('nothing said is a client', enquiryKind('') === 'client' && enquiryKind(null) === 'client');
check('the card says it is not a client', enquirySummary('partner', 'Example Lead', 'Brent') === 'Partnership enquiry from Example Lead (Brent). Not a client.');

// where a new client came from (BIN-3), and who they go to (TEAM-1)
const ex = (o: Record<string, unknown> = {}) => ({ doc_type: 'applicant_referral', transcription: 'Hello, looking for a studio', applicant: { full_name: 'First Last' }, ...o }) as Parameters<typeof sourceOf>[0];
check('from: a website form', sourceOf(ex(), 'Website referral (auto)', false) === 'website');
check('from: an officer wins over how it arrived', sourceOf(ex({ applicant: { full_name: 'First Last', officer_email: 'officer@example.gov.uk' } }), 'Outlook: email from an officer', false) === 'officer');
check('from: an email, WhatsApp, a phone call', sourceOf(ex(), 'Outlook: email from someone', false) === 'email' && sourceOf(ex({ transcription: 'WhatsApp chat with First' }), null, true) === 'whatsapp' && sourceOf(ex(), 'phone call', false) === 'phone');
check('from: a screenshot or pasted words when nothing says more', sourceOf(ex(), null, true) === 'screenshot' && sourceOf(ex(), 'Pasted text', false) === 'pasted');
check('older free text is kept as typed and counted as something else', sourceWords('A partner agency') === 'A partner agency' && sourceGroup('A partner agency') === 'other' && sourceGroup(null) === null && sourceWords('website') === 'Website form');
const load = [{ assigned_to: 'o', stage: 'referred' }, { assigned_to: 'o', stage: 'lead' }, { assigned_to: 'm', stage: 'referred' }, { assigned_to: 'm', stage: 'lost' }] as Applicant[];
const who = (r: Parameters<typeof assigneeFor>[0]) => assigneeFor(r, { ownerId: 'o', meId: 'm', team: ['o', 'm'], applicants: load });
check('new clients: the owner, whoever confirms, whoever has fewest, nobody', who('owner') === 'o' && who('confirmer') === 'm' && who('fewest') === 'm' && who('nobody') === null);

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
