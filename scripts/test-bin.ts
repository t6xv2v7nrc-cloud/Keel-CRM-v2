// Checks for the Bin's words (December 2026 revamp): what each kind of item is called, how sure the read was, the
// reading steps, why Keel thinks it is the same person, and pasted words read as an enquiry or any other message.
// Run with: npx tsx scripts/test-bin.ts
import { DOC_TYPES } from '../src/types/extraction';
import { BIN_STEPS, confidenceWords, docTypeWords, matchReasonWords, readPastedText, stepsDone } from '../src/lib/binWords';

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

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
