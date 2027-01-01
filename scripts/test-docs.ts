// CLAUDE.md is read at the start of every piece of work, so it stays small, and it and docs/ only say what is still true: every file
// named is there, every link opens, and every name in backticks is still in the code.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';

let bad = 0;
const check = (what: string, wrong: string[] | boolean) => {
  const ok = Array.isArray(wrong) ? wrong.length === 0 : wrong;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${Array.isArray(wrong) && !ok ? `: ${wrong.slice(0, 12).join(', ')}` : ''}`);
  if (!ok) bad++;
};
const read = (f: string) => readFileSync(f, 'utf8');
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));

const main = read('CLAUDE.md');
const guides = readdirSync('docs').filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`);
const all = ['CLAUDE.md', 'README.md', ...guides];
check('CLAUDE.md is under 20 KB', statSync('CLAUDE.md').size < 20_000);
check('CLAUDE.md says when to read each file in docs/ (the website one is linked from the Bin\'s)', guides.filter((g) => g !== 'docs/website-sync.md' && !main.includes(`](${g})`)));
check('every link opens', all.flatMap((f) => [...read(f).matchAll(/\]\((?!https?:|#|mailto:)([^)#]+)/g)].map((m) => m[1]).filter((to) => !existsSync(join(dirname(f), to))).map((to) => `${f} to ${to}`)));

// where things live: the list and the folders say the same
const listed = (from: string, to: string) => new Set([...main.slice(main.indexOf(from), main.indexOf(to)).matchAll(/^- ((?:`\w+`(?:, )?)+):/gm)].flatMap((m) => [...m[1].matchAll(/`(\w+)`/g)].map((x) => x[1])));
const same = (said: Set<string>, there: string[]) => [...there.filter((x) => !said.has(x)).map((x) => `${x} is not listed`), ...[...said].filter((x) => !there.includes(x)).map((x) => `${x} is gone`)];
check('every folder in src/features is listed, and none that has gone', same(listed('`src/features/`', '`src/components/`'), readdirSync('src/features')));
check('every file in src/lib is listed, and none that has gone', same(listed('`src/lib/`, the rules', '## Commands'), readdirSync('src/lib').map((f) => basename(f, extname(f)))));

// what the words name is still in Keel
const files = ['src', 'scripts', 'netlify', 'public', 'supabase'].flatMap(walk);
const names = new Set([...files, ...readdirSync('.')].map((f) => basename(f)));
const code = files.filter((f) => /\.(tsx?|mjs|js|css|sql|webmanifest)$/.test(f) && !f.endsWith('test-docs.ts')).map(read).join('\n') + ['index.html', 'netlify.toml', 'vite.config.ts', 'package.json'].map(read).join('\n');
const ABOUT = all.filter((f) => f !== 'docs/website-sync.md');
/** not in this repository, and said to be so where they are named */
const OUTSIDE = ['keel_free_property', 'keel_close_expected_incentive', 'toLocaleDateString', '__harness.tsx', '_computedObscuredInset', '_shouldHideTopScrollPocket', 'website_available_homes', 'activity_log', 'eod_reports', 'settings_before_2026_12_13', 'providers_before_2026_12_13'];
check('every file named is there', ABOUT.flatMap((f) => [...read(f).matchAll(/[\w-]+\.(?:tsx?|mjs|css|sql|webp|png)\b/g)].map((m) => m[0]).filter((n) => !names.has(n) && !OUTSIDE.includes(n) && !files.some((x) => x.endsWith(n))).map((n) => `${f} names ${n}`)));
check('every name in backticks is still in the code', ABOUT.flatMap((f) => [...read(f).matchAll(/`([A-Za-z_]\w{3,})(?:\([^`]*\))?`/g)].map((m) => m[1]).filter((n) => !OUTSIDE.includes(n) && !code.includes(n) && !names.has(n)).map((n) => `${f} names ${n}`)));
check('the June build plan is history, not instructions', !/Read `?KEEL_CRM_PLAN/.test(main) && read('docs/old/KEEL_CRM_PLAN.md').startsWith('> **History'));

console.log(bad ? `\n${bad} failed` : '\nAll checks on CLAUDE.md and docs passed');
process.exit(bad ? 1 : 0);
