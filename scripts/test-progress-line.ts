// Checks for the progress bar on every client (December 2026). Run with: npx tsx scripts/test-progress-line.ts
import { progressLineOf, progressSentence } from '../src/lib/progressLine';
import { triageOf } from '../src/lib/triage';
import type { Station, StationKey, StationState } from '../src/lib/triage';
import { DEFAULT_SETTINGS, setActiveSettings } from '../src/lib/settings';
import type { Applicant, Deal } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};
setActiveSettings(DEFAULT_SETTINGS);

const KEYS: StationKey[] = ['received', 'details', 'replied', 'matched', 'sent', 'viewing', 'offer', 'housed'];
const line = (states: Partial<Record<StationKey, StationState>>, extra: { late?: boolean; next?: string; note?: Partial<Record<StationKey, string>> } = {}, why = {}) => {
  const stations = KEYS.map((key): Station => ({ key, label: key, state: states[key] ?? 'todo', at: null, note: extra.note?.[key] ?? null }));
  return progressLineOf({ stations, late: !!extra.late, next: extra.next ? { title: extra.next } as never : null }, why);
};

const fresh = line({ received: 'done', details: 'now', replied: 'skip', matched: 'now' });
check('a station that does not apply has no piece', fresh.of === 7 && !fresh.segments.some((s) => s.key === 'replied'), String(fresh.of));
check('just in, with answers missing', fresh.at === 'Details to fill in' && fresh.done === 1, fresh.at);
check('nothing in stock fits', line({ received: 'done', details: 'done', replied: 'skip', matched: 'now' }).at === 'No home fits yet');
check('homes found, none sent', line({ received: 'done', details: 'done', replied: 'skip', matched: 'done', sent: 'now' }).at === 'Homes found, none sent yet');
check('homes sent', line({ received: 'done', details: 'done', replied: 'skip', matched: 'done', sent: 'done' }).at === 'Homes sent');
check('a viewing booked says when', line({ received: 'done', details: 'done', matched: 'done', sent: 'done', viewing: 'now' }, { note: { viewing: 'Tue 5 Jan, 2pm' } }).at === 'Viewing booked, Tue 5 Jan, 2pm');
const late = line({ received: 'done', details: 'done', matched: 'done', sent: 'done', viewing: 'late' }, { late: true, next: 'Say how it went' });
check('a viewing with nothing recorded is late, in words as well as gold', late.at === 'Viewing to record' && late.late && late.segments.find((s) => s.key === 'viewing')?.state === 'late');
check('housed fills the line', line(Object.fromEntries(KEYS.map((k) => [k, 'done']))).done === 8);

const lost = line({ received: 'done', details: 'done', replied: 'skip', matched: 'now' }, { next: 'Chase' }, { lost: true });
check('lost: closed, nothing next, nothing glowing', lost.at.startsWith('Closed') && lost.next === null && lost.still && !lost.late && lost.segments.every((s) => s.state === 'done' || s.state === 'todo'), lost.at);
const iced = line({ received: 'done', details: 'now', replied: 'late', matched: 'now' }, { late: true, next: 'Reply' }, { iced: true });
check('on ice: says so, never late', iced.at.startsWith('On ice') && !iced.late && iced.next === null, iced.at);
check('never says "no home fits" for someone nobody is looking for', !/fits/.test(lost.at + iced.at));

// from a real client, through triage
const client = { id: 'c1', full_name: 'First Last', stage: 'referred', household_type: 'single', adults: 1, on_uc: true, pip: false, age_band: '35_plus', postcode_area: 'HA', benefit_cap: 'not_capped',
  created_at: '2026-12-10T10:00:00Z', updated_at: '2026-12-10T10:00:00Z' } as unknown as Applicant;
const at = new Date(2026, 11, 14, 11);
const none = progressLineOf(triageOf(client, { properties: [], deals: [], now: at } as never));
const sent = progressLineOf(triageOf(client, { properties: [], deals: [{ id: 'd1', applicant_id: 'c1', property_id: null, address: '1 Sample Road', status: 'sent', viewing_at: null, created_at: '2026-12-12T10:00:00Z', updated_at: '2026-12-12T10:00:00Z' } as unknown as Deal], now: at } as never));
check('it moves on when homes are sent', none.at === 'No home fits yet' && sent.at === 'Homes sent' && sent.done > none.done, `${none.at} > ${sent.at}`);
check('the step it says is the furthest piece they have got to', sent.step === sent.segments.map((s) => s.state).lastIndexOf('done') + 1 && none.step <= sent.step && sent.step <= sent.of, `${none.step}, ${sent.step} of ${sent.of}`);
check('read aloud: how far, out of how many', /\d of \d/.test(progressSentence(sent)), progressSentence(sent));
check('no em dashes', ![none, sent, lost, iced].some((l) => (l.at + (l.next ?? '')).includes('\u2014')));

console.log(failed ? `\n${failed} FAILED` : '\nAll passed');
process.exit(failed ? 1 : 0);
