// Checks the colours in src/styles/tokens.css (1 January 2027, his design brief: "Name colours by their job", "Text needs at
// least 4.5 to 1"): every contrast worked out again from the file itself, in light and dark, and every old colour name gone.
// Run with: npx tsx scripts/test-inks.ts        (add --table to print the table of colours and scores)
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${!ok && detail ? `\n      ${detail}` : ''}`);
  if (!ok) failed += 1;
};
const css = readFileSync('src/styles/tokens.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const read = (block: string) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2].toUpperCase()]));
const cut = css.indexOf("[data-theme='dark']");
const light = read(css.slice(0, cut));
const dark = { ...light, ...read(css.slice(cut)) };

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const score = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// words on each kind of paper they are written on
const WORDS = ['text', 'quiet', 'action', 'new', 'good', 'late', 'danger'];
const PAPER = ['page', 'card', 'soft', 'picked'];
// words on a filled thing
const ON: Array<[string, string]> = [['on-action', 'action'], ['on-action', 'action-hover'], ['page', 'text'], ['page', 'good'], ['page', 'late'], ['danger', 'danger-soft'], ['on-badge', 'badge'],
  ['chart-on-soft', 'chart-step-1'], ['chart-on-soft', 'chart-step-2'], ['chart-on-strong', 'chart-step-3'], ['chart-on-strong', 'chart-step-4'],
  ...[1, 2, 3, 4, 5].map((n): [string, string] => [`chart-on-cat-${n}`, `chart-cat-${n}`]), ['chart-on-none', 'chart-none']];
// edges and bars need 3 to 1 to be seen
const SEEN = ['badge', 'edge', 'chart', 'chart-edge', 'chart-cat-1', 'chart-cat-2', 'chart-cat-3', 'chart-cat-4', 'chart-cat-5', 'focus-ring'];

for (const [name, c] of [['light', light], ['dark', dark]] as const) {
  const faint: string[] = [];
  for (const w of WORDS) for (const p of PAPER) if (score(c[w], c[p]) < 4.5) faint.push(`${w} on ${p} ${score(c[w], c[p]).toFixed(1)}`);
  for (const [w, p] of ON) if (score(c[w], c[p]) < 4.5) faint.push(`${w} on ${p} ${score(c[w], c[p]).toFixed(1)}`);
  check(`${name}: every word is at least 4.5 to 1`, faint.length === 0, faint.join(', '));
  const unseen = SEEN.filter((e) => score(c[e], c.page) < 3).map((e) => `${e} ${score(c[e], c.page).toFixed(1)}`);
  check(`${name}: every edge and bar is at least 3 to 1`, unseen.length === 0, unseen.join(', '));
}
check('every colour has a dark one of its own', Object.keys(light).filter((k) => k !== 'strip' && !(k in read(css.slice(cut)))).length === 0,
  Object.keys(light).filter((k) => !(k in read(css.slice(cut)))).join(', '));

// the scores written beside the colours are the real ones
const raw = readFileSync('src/styles/tokens.css', 'utf8');
const wrong: string[] = [];
for (const [part, c] of [[raw.slice(0, raw.indexOf("[data-theme='dark']")), light], [raw.slice(raw.indexOf("[data-theme='dark']")), dark]] as const)
  for (const m of part.matchAll(/--([\w-]+):\s*#[0-9A-Fa-f]{6};\s*\/\*[^*]*?\b(\d+\.\d)\b[^*]*\*\//g)) {
    const on = m[1] === 'on-action' ? c.action : c.page;
    if (Math.abs(score(c[m[1]], on) - Number(m[2])) > 0.06) wrong.push(`${m[1]} says ${m[2]}, is ${score(c[m[1]], on).toFixed(1)}`);
  }
check('the scores in the file are right', wrong.length === 0, wrong.join(', '));

// every name used is one this file has, and none of the old names is left
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk('src').filter((f) => /\.(tsx?|css)$/.test(f) && !f.endsWith('__harness.tsx'));
const known = new Set([...raw.matchAll(/--([\w-]+):/g)].map((m) => m[1]));
for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/(?:^|[\s;{'"])--([\w-]+)['"]?\s*:/g)) known.add(m[1]); // names a page sets for itself
known.add('shade'); // PropertyMap.tsx gives each borough its provider's colour
const lost = files.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/var\(--([\w-]+?)(?=[,)])/g)].map((m) => m[1]).filter((n) => !known.has(n) && !/^(tw|radix|color|radius)-/.test(n)).map((n) => `${n} (${f})`));
check('every colour name used is in the file', lost.length === 0, [...new Set(lost)].join(', '));
const OLD = /var\(--(accent|ink|surface|paper|hull|link|brass|gold|navy|royal|sky|bar|line-strong|shadow-card|stage|chip|urgent|viz|tier)\b/;
const old = files.filter((f) => OLD.test(readFileSync(f, 'utf8')));
check('no colour is named after its colour', old.length === 0, old.join(', '));

if (process.argv.includes('--table')) {
  console.log('\nname, light, score, dark, score');
  for (const k of ['page', 'card', 'soft', 'picked', 'text', 'quiet', 'action', 'on-action', 'new', 'good', 'late', 'danger', 'edge', 'line', 'chart']) {
    const on = k === 'on-action' ? 'action' : 'page';
    console.log(`${k}, ${light[k]}, ${score(light[k], light[on]).toFixed(1)}, ${dark[k]}, ${score(dark[k], dark[on]).toFixed(1)}`);
  }
}
console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
