// Checks the pen look (1 January 2027, his design brief): shading only where he said, drawn once; gold only in the logo; one
// "?" a page; the thing to do in words. Run with: npx tsx scripts/test-pen.ts
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { bucketLevel } from '../src/lib/pen';
import { nextSentence, nextWords } from '../src/lib/nextThing';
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
  'src/features/pipeline/Buckets.tsx': 'the buckets',
  'src/App.tsx': 'Keel opening',
};
const shaded = files.filter((f) => /<Pen(Picture|Scene|Boat)\b/.test(text(f)) && !(f in SHADED));
check('pen shading only on the buckets, sign in, loading and empty pages', shaded.length === 0, shaded.join(', '));
const pen = text('src/components/ui/Pen.tsx');
check('it draws once, and not at all with Reduce motion', /DRAWN\.has\(name\)/.test(pen) && /prefers-reduced-motion: reduce/.test(pen) && !/setInterval/.test(pen));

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

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
