// Asking a client for what is missing (lib/askInfo.ts): only the questions Keel has no answer to, in words a client
// understands, from the team's wording; noted on the timeline without the answers. Made-up clients.
// Run with: npx tsx scripts/test-ask-info.ts
import { askedNote, askedState, askText, questionsFor } from '../src/lib/askInfo';
import { matchingGaps, needsInfo } from '../src/lib/clientProfile';
import { noteActivity, readNote } from '../src/lib/contacts';
import { DEFAULT_ASK } from '../src/lib/settings';
import type { Applicant } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${!ok && detail ? `  (${detail})` : ''}`); if (!ok) failed++; };
const client = (x: Partial<Applicant> = {}) => ({
  id: 'c1', full_name: 'Sample Person', phone: '+447700900001', email: null, date_of_birth: null, adults: null, children: null, benefit_type: null, referring_borough: null, source: null, referred_by: null,
  stage: 'referred', budget_pcm: null, lha_band: null, requirements: null, notes: null, on_uc: null, pip: null, lcwra: null, council_registered: null, work_status: null, household_type: null, urgency: null, council: null,
  officer_name: null, officer_email: null, officer_phone: null, housing_situation: null, consent: null, tier: null, benefit_cap: null, created_at: '2026-12-01T09:00:00Z', updated_at: '2026-12-01T09:00:00Z', ...x,
}) as Applicant;
const keys = (a: Applicant) => questionsFor(a).missing.map((q) => q.key).join();

const blank = client();
check('someone with nothing recorded is asked everything that decides their homes', keys(blank) === 'who,age,uc,health,cap,council,area', keys(blank));
const full = client({ adults: 1, children: 0, household_type: 'single', date_of_birth: '1990-05-01', on_uc: true, pip: true, lcwra: false, benefit_cap: 'exempt', council: 'Brent', postcode_area: 'HA9' });
check('someone with every answer is asked nothing', keys(full) === '' && needsInfo(full).length === 0 && matchingGaps(full).length === 0, keys(full));
check('only what is missing: their age', keys({ ...full, pip: false, date_of_birth: null }) === 'age', keys({ ...full, pip: false, date_of_birth: null }));
check('a family is not asked their age, as it does not change what they are paid', !keys(client({ adults: 1, children: 2, household_type: 'family' })).includes('age'));
check('someone not on Universal Credit is not asked about the benefit cap', !keys({ ...full, on_uc: false, benefit_cap: null, pip: false }).includes('cap'));
const everyWord = [...needsInfo(blank), ...matchingGaps(blank)];
check('every gap Keel can name has a question', everyWord.length === 10 && new Set(questionsFor(blank).missing.map((q) => q.key)).size === 7, everyWord.join());
const told = client({ notes: 'I am 41, single, on Universal Credit and PIP. Looking for a 1 bed in Harrow.' });
const q = questionsFor(told);
check('nobody is asked what their notes already say', !q.missing.some((x) => ['uc', 'health', 'cap', 'age', 'who', 'area'].includes(x.key)), q.missing.map((x) => x.key).join());
check('it is offered to save instead, and can still be asked', q.found.some((s) => s.patch.on_uc === true) && q.found.some((s) => s.patch.pip === true) && q.more.some((x) => x.key === 'uc'), q.found.map((s) => s.id).join());
check('what is truly missing is still asked', q.missing.map((x) => x.key).join() === 'council', q.missing.map((x) => x.key).join());
const more = questionsFor(full).more.map((q) => q.key).join();
check('other things nobody has answered can be added', more.includes('work') && more.includes('topup') && more.includes('email') && !more.includes('phone'), more);

const two = questionsFor(blank).missing.slice(0, 2);
const text = askText('Sample Person', two, 'First Last');
check('the message greets them by first name, says who is writing, and numbers the questions', text.startsWith('Hi Sample, this is First Last from Keel Lettings.') && /\n1\. Who will live there with you\?.*\n2\. How old are you\?\n/.test(text) && text.endsWith('First Last, Keel Lettings'), text);
check('one question needs no number', !/1\. /.test(askText('Sample Person', two.slice(0, 1), 'First Last')) && askText('Sample Person', two.slice(0, 1), 'First Last').includes('Who will live there with you?'));
const nameless = askText('Sample Person', two, null);
check('with no name saved it still reads properly', nameless.startsWith('Hi Sample, this is Keel Lettings.') && nameless.endsWith('\nKeel Lettings') && !nameless.includes('{'), nameless);
check('their own wording works, either spelling of the placeholders', askText('Sample Person', two, 'First Last', 'Hello {first_name}\n{ Questions }') === `Hello Sample\n1. ${two[0].ask}\n2. ${two[1].ask}`);
check('plain English: no em dashes, no jargon left unexplained', !/—/.test(DEFAULT_ASK + questionsFor(blank).missing.map((q) => q.ask).join('') + questionsFor(blank).more.map((q) => q.ask).join('')) && !/shared rate|LHA|tier|SAR/.test(text));

const note = askedNote(questionsFor(blank).missing);
check('the timeline says what was asked', note === 'Asked for: who is moving in, age, Universal Credit, PIP or LCWRA, benefit cap, council, where they want to live', note);
const act = noteActivity('whatsapp', note);
const last = { at: '2026-12-26T10:00:00Z', channel: 'whatsapp' as const, text: readNote(act)!.text, actor: null };
check('read back: asked, and waiting', askedState(blank, last)?.at === last.at && askedState(blank, last)?.what.startsWith('who is moving in') === true);
check('not once they have written back', askedState({ ...blank, last_inbound_at: '2026-12-27T10:00:00Z' }, last) === null && askedState({ ...blank, last_inbound_at: '2026-12-20T10:00:00Z' }, last) !== null);
check('asked in a warm-up counts as asked', askedState(blank, { ...last, text: `Warm-up 1 of 2: a${last.text.slice(1)}` })?.what === askedState(blank, last)?.what);
check('nor when something else was said since', askedState(blank, { ...last, text: 'Talked about Thursday' }) === null && askedState(blank, null) === null);

console.log(failed ? `\n${failed} failed` : '\nAll asking checks pass');
process.exit(failed ? 1 : 0);
