// Checks that rounded boxes never come back: one corner everywhere, 2px (31 December 2026). Only real circles stay round.
// Run with: npx tsx scripts/test-square.ts
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${!ok && detail ? `\n${detail}` : ''}`);
  if (!ok) failed += 1;
};
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk('src').filter((f) => /\.(tsx?|css)$/.test(f));
const linesOf = (f: string) => readFileSync(f, 'utf8').split('\n').map((text, i) => ({ at: `${f}:${i + 1}`, text }));
const all = files.flatMap(linesOf);
const bad = (list: typeof all) => list.map((l) => `      ${l.at}  ${l.text.trim().slice(0, 140)}`).join('\n');

// 1. every size a class can name is the one corner
const css = readFileSync('src/index.css', 'utf8');
const theme = /@theme \{([^}]*)\}/.exec(css)?.[1] ?? '';
for (const size of ['', '-xs', '-sm', '-md', '-lg', '-xl', '-2xl', '-3xl', '-4xl']) {
  check(`--radius${size} is 2px`, new RegExp(`--radius${size}: 2px;`).test(theme));
}

// 2. no size of its own in a class
const own = all.filter((l) => /\brounded(?:-[a-z]{1,2})?-\[/.test(l.text));
check('no class gives a corner a size of its own', own.length === 0, bad(own));

// 3. rounded-full only on what is really a circle: a small dot (as wide as it is tall, 12px at most), or initials
const CIRCLES: Record<string, RegExp> = {
  'src/components/ui/Visuals.tsx': /place-items-center rounded-full font-semibold"$/, // Avatar
  'src/features/pipeline/Colour.tsx': /group relative shrink-0 rounded-full/, // the button round a client's initials
  'src/Shell.tsx': /h-\[34px\] w-\[34px\] .*font-semibold/, // your own initials
  'src/features/councils/parts.tsx': /width: size, height: size/, // a council's status dot
  'src/features/properties/ProviderTag.tsx': /keel-provider-dot/, // a provider's dot, like their pins
  'src/components/ui/NewBadge.tsx': /className=\{`keel-new rounded-full/, // the red circle for something new (pen and flow, 1 January 2027), the only round badge; CountBadge stays square
};
const small = (s: string) => {
  const m = /\bh-(\[?[\d.]+(?:px\])?) w-(\[?[\d.]+(?:px\])?)/.exec(s);
  if (!m || m[1] !== m[2]) return false;
  return m[1].startsWith('[') ? parseFloat(m[1].slice(1)) <= 12 : Number(m[1]) <= 3;
};
const round = all.filter((l) => /rounded(-[a-z]{1,2})?-full/.test(l.text) && !/^\s*(\/\/|\*|\/\*|names\.)/.test(l.text) && !l.at.startsWith('src/index.css'))
  .filter((l) => !small(l.text) && !CIRCLES[l.at.split(':')[0]]?.test(l.text.trimEnd()));
check('only circles are round', round.length === 0, bad(round));

// 4. stylesheets: 2px or nothing, but for map pins and the "you are here" dot
const PINS = /\.keel-pin|\.keel-council b|\.keel-me/;
const rules = files.filter((f) => f.endsWith('.css')).flatMap((f) => {
  const text = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  return [...text.matchAll(/([^{}]+)\{([^{}]*border-radius:\s*([^;}]+)[^{}]*)\}/g)].map((m) => ({ f, on: m[1].trim(), size: m[3].trim() }));
}).filter((r) => !['0', '2px', 'inherit'].includes(r.size) && !PINS.test(r.on));
check('no rounded box in a stylesheet', rules.length === 0, rules.map((r) => `      ${r.f}  ${r.on} ${r.size}`).join('\n'));

// 5. styles written in the page, and corners drawn in a chart. The emails and the printed invoice keep their own look
const OWN_LOOK = /src\/lib\/mailerFormat\.ts|src\/features\/money\/InvoicePage\.tsx|src\/components\/ui\/Icon\.tsx/;
const inline = all.filter((l) => !OWN_LOOK.test(l.at) && /borderRadius|\brx=(?:\{|")(?:[3-9]|\d\d|2\.)/.test(l.text) && !/borderRadius: ?(?:2|'2px')\b/.test(l.text));
check('no rounded box drawn in a page or a chart', inline.length === 0, bad(inline));

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
