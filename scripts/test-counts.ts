// The figures add up, everywhere: every client in one group, every chip opening exactly its own number.
// Run: npx tsx scripts/test-counts.ts
import { bucketOf, clientCounts, countWords, propertyCounts, websiteHomes, websiteReason } from '../src/lib/counts';
import { applyFilters, DEFAULT_FILTERS, filtersFromParams, isActive } from '../src/lib/search';
import type { StageFilter } from '../src/lib/search';
import { APPLICANT_STAGES } from '../src/types/extraction';
import type { Applicant, Property } from '../src/lib/types';

let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  got ${JSON.stringify(got)}`}`); if (!ok) failed += 1; };

const now = new Date();
const day = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString();
let id = 0;
const client = (stage: string, extra: Partial<Applicant> = {}) => ({ id: String(++id), full_name: `Test Person ${id}`, stage, created_at: day(-3), updated_at: day(-1), ...extra }) as unknown as Applicant;

const onIce = client('referred', { iced_at: day(-5), iced_until: null } as Partial<Applicant>);
check('a referred client on ice is on ice, not active', bucketOf(onIce) === 'iced' && !isActive(onIce));
const back = client('referred', { iced_at: day(-9), iced_until: day(-1).slice(0, 10) } as Partial<Applicant>);
check('one whose return date has passed is active again', bucketOf(back) === 'active' && isActive(back));
check('a housed client once put on ice is housed', bucketOf(client('placed', { iced_at: day(-5) } as Partial<Applicant>)) === 'housed');
check('a lost client once put on ice is lost', bucketOf(client('lost', { iced_at: day(-5) } as Partial<Applicant>)) === 'lost');

// the figures from the evening of 24 December: Fee invoiced and Fee paid were the ten missing from the chips
const evening = [
  ...Array.from({ length: 3 }, () => client('lead')), ...Array.from({ length: 147 }, () => client('referred')), ...Array.from({ length: 2 }, () => client('viewing')),
  ...Array.from({ length: 2 }, () => client('referred', { iced_at: day(-2) } as Partial<Applicant>)), client('viewing', { iced_at: day(-2) } as Partial<Applicant>),
  ...Array.from({ length: 3 }, () => client('placed')), client('fee_invoiced'), ...Array.from({ length: 9 }, () => client('fee_paid')), ...Array.from({ length: 367 }, () => client('lost')),
];
const e = clientCounts(evening);
check('24 December: 152 active, 3 on ice, 13 housed, 367 lost, 535 in all', e.active === 152 && e.iced === 3 && e.housed === 13 && e.lost === 367 && e.all === 535, e);
check('said in words', countWords(e) === '152 active, 3 on ice, 13 housed, 367 lost', countWords(e));

// any set of clients: the groups add up to All, the stages to Active, and each chip opens exactly its number
let sums = true, stages = true, chips = true, badChip = '';
for (let round = 0; round < 200; round++) {
  const list = Array.from({ length: Math.floor(Math.random() * 60) }, () => client(APPLICANT_STAGES[Math.floor(Math.random() * APPLICANT_STAGES.length)],
    Math.random() < 0.3 ? { iced_at: day(-4), iced_until: Math.random() < 0.5 ? null : day(Math.random() < 0.5 ? 6 : -2).slice(0, 10) } as Partial<Applicant> : {}));
  const c = clientCounts(list);
  if (c.active + c.iced + c.housed + c.lost !== c.all || c.all !== list.length) sums = false;
  const s = (k: string) => c.stage[k as keyof typeof c.stage] ?? 0;
  if (s('lead') + s('referred') + s('viewing') + s('offer') !== c.active || s('placed') + s('fee_invoiced') + s('fee_paid') !== c.housed) stages = false;
  for (const k of ['active', 'iced', 'housed', 'lost', 'all', ...APPLICANT_STAGES] as StageFilter[]) {
    const shown = applyFilters(list, { ...DEFAULT_FILTERS, stage: k }).length;
    const figure = k === 'active' || k === 'iced' || k === 'housed' || k === 'all' ? c[k] : s(k);
    if (shown !== figure) { chips = false; badChip = `${k}: ${figure} on the chip, ${shown} in the list`; }
  }
}
check('Active + On ice + Housed + Lost = All, for 200 random lists', sums);
check('the stages add up to Active, and to Housed', stages);
check('every chip opens exactly the number on it', chips, badChip);
check('older links to On ice still open it', filtersFromParams(new URLSearchParams('progress=iced')).stage === 'iced');

// properties
const home = (status: string, extra: Partial<Property> = {}) => ({ id: String(++id), address_line: `${id} Sample Road`, status, borough: 'Harrow', notes: null, not_ready_at: null, availability_confirmed_at: day(-2), created_at: day(-40), ...extra }) as unknown as Property;
const homes = [...Array.from({ length: 101 }, () => home('void')), ...Array.from({ length: 22 }, () => home('let')), home('withdrawn')];
const p = propertyCounts(homes);
check('available + under offer + let + withdrawn = All', p.available + p.under_offer + p.let + p.withdrawn === p.all && p.all === 124 && p.withdrawn === 1, p);
check('on the website: ready, with a borough, confirmed in the last 30 days', websiteReason(home('void')) === null);
check('not on it: marked not ready', websiteReason(home('void', { not_ready_at: day(-1) })) === 'Marked not ready');
check('not on it: never confirmed', websiteReason(home('void', { availability_confirmed_at: null })) === 'Never confirmed as available');
check('not on it: confirmed 31 days ago; 29 days ago still is', websiteReason(home('void', { availability_confirmed_at: day(-31) })) === 'Not confirmed for 30 days' && websiteReason(home('void', { availability_confirmed_at: day(-29) })) === null);
check('not on it: no borough, or a safeguarding note', websiteReason(home('void', { borough: ' ' })) === 'No borough set' && websiteReason(home('void', { notes: 'Safeguarding: do not place families' })) === 'Safeguarding note: do not place');
const w = websiteHomes([home('void'), home('void', { availability_confirmed_at: null }), home('void', { availability_confirmed_at: null, not_ready_at: day(-1) }), home('let')]);
check('each available home is on the website or has one reason', w.on.length === 1 && w.off.length === 2 && w.off.reduce((s, g) => s + g.homes.length, 0) === 2, w.off.map((g) => [g.reason, g.homes.length]));

console.log(failed ? `\n${failed} failed` : '\nAll passed');
if (failed) process.exitCode = 1;
