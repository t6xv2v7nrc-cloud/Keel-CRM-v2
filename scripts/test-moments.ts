// Checks the pen moments (lib/moments.ts, drawings.ts, momentNow.ts): which play and which never do, that two are never stacked,
// that several payments marked together play once, and that nothing plays with movement Off or moves with Reduce Motion on.
// Run with: npx tsx scripts/test-moments.ts
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DRAWINGS } from '../src/lib/drawings';
import type { Stroke } from '../src/lib/drawings';
import { allDone, EVERY_MOMENT, howItPlays, MOMENTS, MOVEMENTS, together, wins } from '../src/lib/moments';
import { DEFAULT_SETTINGS, mergeSettings, myPart, teamPart } from '../src/lib/settings';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${!ok && detail ? `\n      ${detail}` : ''}`);
  if (!ok) failed += 1;
};
const src = (f: string) => readFileSync(f, 'utf8');
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const at = join(dir, f); return statSync(at).isDirectory() ? files(at) : /\.tsx?$/.test(f) ? [at] : []; });

// ── what plays, and for whom ──────────────────────────────────────
check('six moments, and no name for bad news', EVERY_MOMENT.join() === 'paid,moved,viewing,client,reply,done');
check('Full plays them all', EVERY_MOMENT.every((m) => howItPlays(m, 'full', false) === 'drawn'));
check('Small plays the pop-up drawings and the badges, not the big ones', EVERY_MOMENT.filter((m) => howItPlays(m, 'small', false)).join() === 'moved,viewing,client,reply' && howItPlays('badge', 'small', false) === 'drawn');
check('Off plays nothing at all', [...EVERY_MOMENT, 'flow', 'badge'].every((m) => howItPlays(m as 'paid', 'off', false) === null));
check('Reduce Motion: every drawing is simply there, finished', EVERY_MOMENT.every((m) => howItPlays(m, 'full', true) === 'finished') && howItPlays('badge', 'full', true) === null);
check('Off wins over that too', EVERY_MOMENT.every((m) => howItPlays(m, 'off', true) === null));
check('nothing plays before the person\'s own setting has loaded', EVERY_MOMENT.every((m) => howItPlays(m, null, false) === null));
check('it is each person\'s own setting, Full as standard', DEFAULT_SETTINGS.movement === 'full' && 'movement' in myPart(DEFAULT_SETTINGS) && !('movement' in teamPart(DEFAULT_SETTINGS)) && mergeSettings({ movement: 'off' }, { movement: 'small' }).movement === 'small');
check('three choices', MOVEMENTS.map((m) => m.label).join() === 'Full,Small,Off');

// ── never two ─────────────────────────────────────────────────────
check('the bigger one wins', wins('paid', 'moved') && wins('moved', 'viewing') && !wins('viewing', 'moved') && !wins('moved', 'paid'));
check('level, the first one stays and the other is an ordinary pop-up', !wins('reply', 'client') && !wins('client', 'client') && wins('client', null));
check('several payments marked together are one, with the total', together(together(1400, 250.5), 99.5) === 1750);
check('a part nobody recorded adds no figure, and alone gives none', together(1400, null) === 1400 && together(null, null) === null);

// ── all done today ────────────────────────────────────────────────
check('clearing the last thing plays it', allDone(1, 0, '2027-01-04', null));
check('once a day at most', !allDone(1, 0, '2027-01-04', '2027-01-04') && allDone(1, 0, '2027-01-05', '2027-01-04'));
check('not for a bucket that was empty when Keel opened', !allDone(null, 0, '2027-01-04', null) && !allDone(0, 0, '2027-01-04', null));
check('not while anything is left', !allDone(3, 2, '2027-01-04', null));

// ── the drawings ──────────────────────────────────────────────────
const strokes = (m: (typeof EVERY_MOMENT)[number]): Stroke[] => DRAWINGS[m].flatMap((p) => (p.kind === 'line' ? [p] : p.kind === 'new' ? [] : p.lines));
check('every moment has one', EVERY_MOMENT.every((m) => strokes(m).length >= 3));
check('only blue, green and black ink', EVERY_MOMENT.every((m) => strokes(m).every((s) => ['action', 'good', 'text'].includes(s.ink))));
const ends = (m: (typeof EVERY_MOMENT)[number]) => Math.max(...strokes(m).map((s) => s.at + s.takes), ...DRAWINGS[m].map((p) => (p.kind === 'wave' ? p.at + 1.8 : p.kind === 'sail' ? p.at + 2.6 : 0)));
check('Money in is drawn well inside its two seconds', ends('paid') <= 1.5, String(ends('paid')));
check('a pop-up is finished before it goes', (['client', 'reply', 'viewing', 'moved'] as const).every((m) => ends(m) <= 4.5), (['client', 'reply', 'viewing', 'moved'] as const).map(ends).join());
const drawing = src('src/components/ui/Drawing.tsx'), css = src('src/index.css');
check('each line is two strokes, a hair apart', /\[0, 1\]\.map/.test(drawing) && /translate\(\.9 \.7\)/.test(drawing));
const inkCss = css.slice(css.indexOf('/* the pen moments'), css.indexOf('.keel-ink.is-finished'));
check('each is drawn once and stops', !/infinite/.test(inkCss) && /ease-in-out 4 alternate/.test(inkCss));
check('Reduce Motion stops them in the style sheet as well', /prefers-reduced-motion: reduce\) \{[\s\S]*?\.keel-ink \* \{ animation: none !important; \}/.test(css));

// ── who asks for them ─────────────────────────────────────────────
const all = files('src').map((f) => ({ f, text: src(f) }));
const calls = (re: RegExp) => all.filter((x) => re.test(x.text)).map((x) => x.f).sort();
check('Money in only from marking paid on Finances', calls(/\bmoneyIn\(/).filter((f) => !/lib\/momentNow|settings\//.test(f)).join() === 'src/features/money/Money.tsx', calls(/\bmoneyIn\(/).join());
const finances = src('src/features/money/Money.tsx');
check('only once it has been saved', (finances.match(/moneyIn\(/g) ?? []).length === 2 && finances.split('moneyIn(').slice(0, 2).every((before) => before.lastIndexOf('onSuccess') > before.lastIndexOf('onError')));
check('and only for something that was not paid already', /status === 'paid' && r\.status !== 'paid'\) moneyIn/.test(finances) && /was && was\.status !== 'paid' && d\.status === 'paid'\) moneyIn/.test(finances));
check('it says Keel\'s part, not the full amount', (finances.match(/moneyIn\(partOf\([^;]*\)\.keel\)/g) ?? []).length === 2);
check('the owed date fix on Data health never plays it', !/moneyIn|useMoment|draw:/.test(src('src/features/health/MoneyFixes.tsx')));
const screen = src('src/features/flow/MoneyInScreen.tsx');
check('any tap closes it, and it sits under the toasts', /onClick=\{closeMoney\}/.test(screen) && /z-\[960\]/.test(screen) && /z-\[1000\]/.test(src('src/components/ui/Toast.tsx')));

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
