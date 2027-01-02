// Checks the pen look (1 January 2027, his design brief): shading only where he said, drawn once; the pen drawings and lines only
// at the moments in his pen and flow brief (the rules are in moments.ts, test-moments.ts and test-flow.ts); gold only in the logo; one
// "?" a page; the thing to do in words. Run with: npx tsx scripts/test-pen.ts
import { phoneShown } from '../src/lib/format';
import { viewingWhen } from '../src/lib/progress';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { bucketLevel } from '../src/lib/pen';
import { nextLink, nextSentence, nextWords } from '../src/lib/nextThing';
import { TIPS } from '../src/lib/guide';
import { HELP } from '../src/lib/help';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${!ok && detail ? `\n      ${detail}` : ''}`);
  if (!ok) failed += 1;
};
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk('src').filter((f) => /\.tsx$/.test(f) && !f.endsWith('__harness.tsx'));
const text = (f: string) => readFileSync(f, 'utf8');

// ── how full a bucket is drawn ────────────────────────────────────
check('an empty bucket is empty', bucketLevel(0, 20) === 0 && bucketLevel(0, 0) === 0);
check('one person can still be seen', bucketLevel(1, 400) >= 0.05);
check('the fullest is nearly to the top, never over it', bucketLevel(20, 20) > 0.9 && bucketLevel(20, 20) < 1);
check('more people, fuller', bucketLevel(5, 20) < bucketLevel(10, 20));

// ── where the shading may be ──────────────────────────────────────
const SHADED: Record<string, string> = {
  'src/components/ui/Pen.tsx': 'the drawings themselves',
  'src/components/ui/Visuals.tsx': 'a page with nothing on it',
  'src/features/auth/AuthGate.tsx': 'sign in, and Keel opening',
  'src/features/pipeline/Tubs.tsx': 'the buckets',
};
const shaded = files.filter((f) => /<Pen(Picture|Scene|Boat)\b/.test(text(f)) && !(f in SHADED));
check('pen shading only on the buckets, sign in, loading and empty pages (and the map of London, test-pen-map.ts)', shaded.length === 0, shaded.join(', '));
const pen = text('src/components/ui/Pen.tsx');
check('it draws once, and not at all with Reduce motion', /DRAWN\.has\(name\)/.test(pen) && /prefers-reduced-motion: reduce/.test(pen) && !/setInterval/.test(pen));

// the other pen drawings: one per moment (moments.ts), only in a pop-up, over the screen for money in, and the boat on Do today
const DRAWN: Record<string, string> = {
  'src/components/ui/Toast.tsx': 'a pop-up: a viewing booked, moved in',
  'src/features/notifications/Notifications.tsx': 'a pop-up from the bell: a new client, an officer writing back',
  'src/features/flow/MoneyInScreen.tsx': 'money in',
  'src/features/pipeline/Tubs.tsx': 'the boat on the empty Do today bucket',
  'src/features/pipeline/Buckets.tsx': 'the same, where an open bucket has a phone\'s screen',
};
const drawn = files.filter((f) => /<Drawing\b/.test(text(f)) && !(f in DRAWN));
check('the pen moments are drawn only where his brief says: lists, forms and client pages stay clean', drawn.length === 0, drawn.join(', '));
const inked = files.filter((f) => /linesOverAll|flowFrom|keel-flow/.test(text(f))).join();
check('the lines are only between the tabs, and behind money in', inked === 'src/Shell.tsx,src/features/flow/MoneyInScreen.tsx', inked);

const waiting = files.filter((f) => /<FlowLines\b/.test(text(f))).join();
check('and round what is loading, nowhere else', waiting === 'src/components/ui/Visuals.tsx,src/features/auth/AuthGate.tsx', waiting);
const london = files.filter((f) => /<LondonDrawing\b/.test(text(f))).join();
check('London is drawn on Properties and in the Mailer only', london === 'src/features/mailer/LondonMap.tsx,src/features/map/PenMap.tsx', london);

// ── one "?" a page ────────────────────────────────────────────────
const ASK = ['src/components/ui/Help.tsx', 'src/components/ui/Visuals.tsx', 'src/features/requests/RequestSheet.tsx'];
const asks = files.filter((f) => /<PageHelp\b/.test(text(f)) && !ASK.includes(f));
check('only a page\'s title (and a sheet over it) has a "?"', asks.length === 0, asks.join(', '));
const topics = Object.keys(HELP).filter((t) => !files.some((f) => new RegExp(`['"]${t}['"]`).test(text(f))));
check('every piece of help can still be reached', topics.length === 0, topics.join(', '));
const long = Object.entries(TIPS).filter(([, w]) => w.length > 60 || (w.match(/[.]/g) ?? []).length !== 1);
check('a tip is one short sentence', long.length === 0, long.map(([k]) => k).join(', '));

// ── the one thing to do, in words ─────────────────────────────────
const a = { full_name: 'Ben Example', officer_name: 'Alex Officer' };
const reply = { kind: 'reply', words: 'Reply to Alex about Ben', why: 'First reply was due 1pm Thu 31 Dec', late: true } as const;
check('the button says what it does', nextWords(a, reply).button === 'Reply to Alex');
check('Home says whose it is and when it was due', nextSentence(a, reply) === 'Alex is waiting for a first reply about Ben. It was due 1pm Thu 31 Dec.', nextSentence(a, reply));
check('one still to come reads right', nextSentence(a, { ...reply, why: 'First reply by 2pm today' }) === 'Alex is waiting for a first reply about Ben. It is due by 2pm today.');
check('a viewing to record', nextWords(a, { kind: 'record', words: 'Record how Ben\'s viewing went', why: 'Sample Road, Thu 31 Dec', late: true }).button === 'Record the viewing');
check('no officer named', nextWords({ full_name: 'Ben Example', officer_name: null }, reply).button === 'Reply to their officer');

// ── A client's page ──
check('a reply is done at the top of their page, the rest in its own card', nextLink('c1', { kind: 'reply', card: 'progress' }) === '/applicants/c1' && nextLink('c1', { kind: 'record', card: 'progress' }) === '/applicants/c1#progress');
check('a phone number reads as people write it', phoneShown('+447700900123') === '07700 900123' && phoneShown('07700 900123') === '07700 900123' && phoneShown(' ext 12 ') === 'ext 12');
check('a day in the middle of a sentence has no capital', /^yesterday, /.test(viewingWhen(new Date(Date.now() - 86_400_000).toISOString())));

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
