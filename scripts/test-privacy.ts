// Checks for personal details (December 2026): the log in plain words, how long people are kept, one person's details as
// a page, and the wording for the website's notice. Run with: npx tsx scripts/test-privacy.ts
import { auditLines, auditWords, KEEP_CHOICES, lastTouched, pastKeeping, personPage, PROCESSOR_WORDS } from '../src/lib/privacy';
import type { AuditRow, PersonRecord } from '../src/lib/privacy';
import { DEFAULT_SETTINGS } from '../src/lib/settings';
import type { Applicant } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};
let id = 0;
const row = (p: Partial<AuditRow>): AuditRow => ({ id: ++id, at: '2026-12-24T10:00:00Z', actor: 'u1', action: 'changed', table_name: 'applicants', record_id: 'c1', client_id: 'c1', fields: ['phone', 'council'], note: null, ...p });
const nameOf = (c: string) => (c === 'c1' ? 'First Last' : null);

const said = auditWords(row({}), 'First Last');
check('a change names the client and the answers, not what they said', /First Last/.test(said) && /phone/.test(said) && /council/.test(said), said);
check('opening a client', /opened/.test(auditWords(row({ action: 'viewed', fields: null }), 'First Last')), auditWords(row({ action: 'viewed', fields: null }), 'First Last'));
check('taking details out says so', /took out First Last's details/.test(auditWords(row({ action: 'exported', fields: null }), 'First Last')));
const many = auditLines(Array.from({ length: 12 }, (_, i) => row({ table_name: 'properties', client_id: null, record_id: `p${i}`, fields: [i % 2 ? 'status' : 'rent_pcm'] })), nameOf);
check('twelve at once is one line', many.length === 1 && many[0].times === 12 && /12 properties/.test(many[0].words), many[0]?.words);
const erased = auditLines([row({ action: 'erased', fields: null }), row({ action: 'erased', fields: null })], nameOf);
check('erasing is never gathered up, and stands out', erased.length === 2 && erased.every((l) => l.serious));

const client = (p: Partial<Applicant>) => ({ id: `a${++id}`, full_name: 'First Last', stage: 'lost', created_at: '2025-01-01T00:00:00Z', ...p }) as Applicant;
const now = new Date('2026-12-24T12:00:00Z');
const list = [client({}), client({ last_contact_at: '2026-10-01T00:00:00Z' }), client({ stage: 'referred' }), client({ stage: 'placed' })];
check('nobody is listed until a time is chosen', DEFAULT_SETTINGS.privacy.keepMonths === 0 && pastKeeping(list, 0, now).length === 0 && KEEP_CHOICES[0][0] === 0);
check('only closed clients with nothing since', pastKeeping(list, 12, now).length === 1 && pastKeeping(list, 12, now)[0] === list[0]);
check('the last thing that happened counts', lastTouched(list[1]) === '2026-10-01T00:00:00Z');

const record: PersonRecord = {
  client: { id: 'c1', full_name: 'First <b>Last</b>', on_uc: true, children: 0, notes: 'Line one\nLine two', pip: null }, timeline: [{ at: '2026-10-01T10:00:00Z', words: 'Called & spoke' }],
  calls: [], homes: [{ at: '2026-10-02T10:00:00Z', address: '1 Example Road', status: 'fell_through' }], received: [], emails: [], requests: [],
};
const page = personPage(record, 'Keel Lettings', now);
check('their words cannot break the page', !page.includes('<b>Last</b>') && page.includes('First &lt;b&gt;Last&lt;/b&gt;') && page.includes('Called &amp; spoke'));
check('yes and no in words, nothing for what is blank', />Yes</.test(page) && !/>null</.test(page) && page.includes('Line one<br>Line two'));
check('an empty part says nothing held', /<h2>Calls<\/h2><p class="none">Nothing held\.<\/p>/.test(page));
check('nothing loads from anywhere else', !/src=|https?:\/\//.test(page));
check('statuses read as words', page.includes('Fell through'));

check('the notice names Anthropic only when it reads screenshots', !/Anthropic/.test(PROCESSOR_WORDS(false)) && /Anthropic/.test(PROCESSOR_WORDS(true)));
check('the notice never mentions incentives, and has no em dash', !/incentive/i.test(PROCESSOR_WORDS(true)) && !PROCESSOR_WORDS(true).includes(String.fromCharCode(8212)));

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
