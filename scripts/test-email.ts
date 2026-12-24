// Checks for email addresses (December 2026): what counts as one, what was meant, and the ones already saved that would
// not arrive. Run with: npx tsx scripts/test-email.ts
import { cleanEmail, emailProblem, isEmail, meantEmail } from '../src/lib/email';
import { emailsToFix } from '../src/lib/emailsToFix';
import type { OfficerRecord } from '../src/lib/councils';
import type { Applicant } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};
for (const e of ['first.last@example.com', 'first+keel@example.co.uk', "o'example@harrow.gov.uk", 'a_b-c@sub.example.org']) check(`${e} is fine`, isEmail(e) && emailProblem(e) === null && meantEmail(e) === null);
for (const e of ['first.last', 'first@last', 'first last@example.com', 'first@@example.com', 'first@example..com', 'first.@example.com', '@example.com', 'first@example.c']) check(`${e} is not`, !isEmail(e) && !!emailProblem(e), emailProblem(e) ?? '');
check('blank is fine', emailProblem('') === null && emailProblem(null) === null && emailProblem('  ') === null);
for (const [typed, meant] of [
  ['first@gmail.con', 'first@gmail.com'], ['first@gmial.com', 'first@gmail.com'], ['first@gmail', 'first@gmail.com'], ['first@gmail,com', 'first@gmail.com'], ['first @ example.com', 'first@example.com'],
  ['first@@example.com', 'first@example.com'], ['first@harrowgov.uk', 'first@harrow.gov.uk'], ['first@example..com', 'first@example.com'], ['first@hotmail.con', 'first@hotmail.com'],
]) check(`${typed} meant ${meant}`, meantEmail(typed) === meant, String(meantEmail(typed)));
check('a wrong one with no telling says so', meantEmail('first') === null && /@/.test(emailProblem('first') ?? ''));
check('tidied as an address book would', cleanEmail(' "First Last" <First.Last@Example.com>; ') === 'first.last@example.com' && cleanEmail('mailto:a@example.com.') === 'a@example.com');

const client = (p: Partial<Applicant>) => ({ id: 'c1', full_name: 'First Last', stage: 'referred', email: null, officer_email: null, ...p }) as Applicant;
const officer = (p: Partial<OfficerRecord>): OfficerRecord => ({ id: 'o1', name: 'Officer One', council: 'Harrow', email: 'officer@harrow.gov.uk', status: 'active', ...p });
const list = emailsToFix(
  [client({ email: 'first@gmail.con' }), client({ id: 'c2', officer_email: 'officer@harrow' }), client({ id: 'c3', stage: 'lost', email: 'nope' }), client({ id: 'c4', email: 'fine@example.com' })],
  [officer({}), officer({ id: 'o2', email: 'officer.two@harrowgov.uk' }), officer({ id: 'o3', status: 'left', email: 'gone' })],
);
check('active clients, their officers and the list, not closed or left', list.map((b) => b.key).join() === 'c:c1,o:c2,l:o2', list.map((b) => b.key).join());
check('each with what was meant when it can tell', list[0].meant === 'first@gmail.com' && list[1].meant === null && list[2].meant === 'officer.two@harrow.gov.uk');

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
