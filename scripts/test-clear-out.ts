// What was taken out on 1 January 2027 (the Calls page and call log, stars, client colours, shading, the "needs a database
// update" notes) leaves nothing broken behind: old settings, links and start pages still work, next steps stay, and a page
// that did not load says so. Run with: npx tsx scripts/test-clear-out.ts
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { addDays, dayLabel, dayWord, isoDay, todayIso } from '../src/lib/days';
import { isLoadProblem, mayAskAgain, whatIsMissing } from '../src/lib/loadProblem';
import { stepsDue, stepState } from '../src/lib/nextStep';
import { DEFAULT_FILTERS, filtersFromParams, filtersToParams } from '../src/lib/search';
import { DEFAULT_SETTINGS, mergeSettings, rowWith, START_PAGES } from '../src/lib/settings';
import type { Applicant } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, seen?: unknown) => { if (!ok) failed += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  got ${JSON.stringify(seen)}`}`); };

// ── Saved settings ─────────────────────────────────────────────────
const OLD = { callAgainAfterNoAnswer: 1, callAgainAfterAnswered: 7, callsView: 'due', starredClients: ['a1'], clientColours: { a1: 'gold' }, colourNames: { gold: 'Ready' }, pipelineShading: 'age' };
const read = mergeSettings({ ...OLD, staleDays: 45 }, { ...OLD, movement: 'less' }) as unknown as Record<string, unknown>;
check('old settings are not read', Object.keys(OLD).every((k) => !(k in read)), Object.keys(read).filter((k) => k in OLD));
check('the ones still used are', read.movement === 'less' && Object.keys(read).sort().join() === Object.keys(DEFAULT_SETTINGS).sort().join());
const row = rowWith({ ...OLD, movement: 'less' }, { movement: 'full', startPage: '/bin' });
check('saving leaves the old ones where they were', Object.entries(OLD).every(([k, v]) => JSON.stringify(row[k]) === JSON.stringify(v)) && row.movement === 'full' && row.startPage === '/bin', row);
check('a row that was never saved is only what is saved now', JSON.stringify(rowWith(undefined, { movement: 'full' })) === '{"movement":"full"}' && JSON.stringify(rowWith(null, {})) === '{}');
check('a start page of Calls opens Home', mergeSettings({}, { startPage: '/calls' }).startPage === '/' && !(START_PAGES as readonly string[]).includes('/calls'));
check('every other start page is kept', START_PAGES.every((p) => mergeSettings({}, { startPage: p }).startPage === p));

// ── Old links ──────────────────────────────────────────────────────
const asked = filtersFromParams(new URLSearchParams('starred=1&colour=gold&tier=2'));
check('starred and colour in a link are ignored, the rest still works', JSON.stringify(asked) === JSON.stringify({ ...DEFAULT_FILTERS, tier: asked.tier }) && String(asked.tier) === '2', asked);
check('and are never written back', [...filtersToParams(asked).keys()].join() === 'tier', filtersToParams(asked).toString());
const shell = readFileSync('src/Shell.tsx', 'utf8');
check('/calls goes to the Pipeline', shell.includes('path="/calls" element={<Navigate to="/pipeline" replace />}'));

// ── Next steps stay ────────────────────────────────────────────────
let n = 0;
const client = (p: Partial<Applicant>): Applicant => ({ id: `a${++n}`, full_name: `Client ${n}`, stage: 'referred', phone: null, email: null, adults: 1, children: 0, tier: 3, tier_locked: true, created_at: '2026-09-01', updated_at: '2026-09-01', ...p } as Applicant);
const late = client({ next_call_at: addDays(-3) }), today = client({ next_call_at: todayIso() }), later = client({ next_call_at: addDays(2) }), none = client({});
const iced = client({ next_call_at: addDays(-9), iced_at: '2026-10-01' }), lost = client({ next_call_at: addDays(-9), stage: 'lost' });
check('due, booked for later, or none', [late, today, later, none].map((a) => stepState(a).kind).join() === 'due,due,scheduled,none');
check('only the one before today is late', JSON.stringify([late, today].map((a) => { const s = stepState(a); return s.kind === 'due' && s.overdue; })) === '[true,false]');
check('on ice or lost: nothing is due', stepState(iced).kind === 'none' && stepState(lost).kind === 'none');
const everyone = [today, none, later, iced, lost, late];
check('the longest late comes first', stepsDue(everyone).map((s) => s.a.id).join() === [late.id, today.id].join());
const pipeline = readFileSync('src/features/pipeline/PipelinePage.tsx', 'utf8');
check('Home\'s link to next steps due shows exactly those it counted', /filters\.calls === 'never' \? !contacts\.has\(a\.id\) : stepState\(a\)\.kind === filters\.calls/.test(pipeline)
  && filtersFromParams(new URLSearchParams('calls=due')).calls === 'due' && readFileSync('src/features/dashboard/DashboardPage.tsx', 'utf8').includes('stepsDue(applicants)'));

// ── Days ───────────────────────────────────────────────────────────
check('days are this device\'s, not UTC', isoDay(new Date(2026, 11, 31, 23, 59)) === '2026-12-31' && isoDay(new Date(2027, 0, 1, 0, 1)) === '2027-01-01');
check('a day beside now, in words', [0, 1, -1, -3, 12].map((d) => dayLabel(addDays(d))).join() === 'Today,Tomorrow,Yesterday,3 days ago,in 12 days' && dayWord(addDays(1)) === 'tomorrow');

// ── What did not load ──────────────────────────────────────────────
check('one thing missing', whatIsMissing(['applicants']) === 'clients');
check('two, and four', whatIsMissing(['properties', 'applicants']) === 'clients and homes' && whatIsMissing(['lha', 'deals', 'applicants', 'properties']) === 'clients, homes, homes sent and viewings and LHA rates', whatIsMissing(['lha', 'deals', 'applicants', 'properties']));
check('more than four are counted', whatIsMissing(['applicants', 'properties', 'deals', 'inbox', 'tasks']) === 'clients, homes, homes sent and viewings and 2 more', whatIsMissing(['applicants', 'properties', 'deals', 'inbox', 'tasks']));
check('something Keel has no word for is still said', whatIsMissing(['something-new']) === 'part of this page' && isLoadProblem(['something-new']));
check('what says so itself is not said twice', !isLoadProblem(['accounts']) && !isLoadProblem(['audit', null, 150]) && isLoadProblem(['applicants', 'a1']));
check('the message is over every page', /<LoadProblem \/>/.test(shell));
check('a page that opens on a failure does not ask again at once, which would go round for ever', !mayAskAgain(1_000_000, 1_000_050) && !mayAskAgain(1_000_000, 1_029_000) && mayAskAgain(1_000_000, 1_031_000)
  && /retryOnMount: \(q\) => mayAskAgain\(q\.state\.errorUpdatedAt\)/.test(readFileSync('src/App.tsx', 'utf8')));

// ── No page asks for a database update ─────────────────────────────
const filesIn = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? filesIn(p) : /\.tsx?$/.test(f) ? [p] : []; });
const asks = [...filesIn('src'), ...filesIn('netlify/functions')].filter((f) => /one-off database update|SQL Editor|UpdateNote|writeDropping/.test(readFileSync(f, 'utf8')));
check('nothing on screen asks for a database update', asks.length === 0, asks);

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
