// Checks that Keel never goes back to looking machine-made (31 December 2026, his look brief): solid surfaces, a flat page, no
// cream, no gold but the logo's (1 January 2027), no sparkles, nothing pulsing, one typeface, sentence case, one box deep, pills only for what decides, plain words.
// Every exception is named here with its reason. Run with: npx tsx scripts/test-look.ts
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${!ok && detail ? `\n${detail}` : ''}`);
  if (!ok) failed += 1;
};
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = [...walk('src').filter((f) => /\.(tsx?|css)$/.test(f) && !f.endsWith('__harness.tsx')), 'index.html'];
interface Line { file: string; at: string; text: string }
const all: Line[] = files.flatMap((f) => readFileSync(f, 'utf8').split('\n').map((text, i) => ({ file: f, at: `${f}:${i + 1}`, text })));
/** a line that is only a comment says nothing on screen */
const isNote = (s: string) => /^\s*(\/\/|\/?\*|\{\/\*|<!--)/.test(s);
const shown = (list: Line[]) => list.slice(0, 20).map((l) => `      ${l.at}  ${l.text.trim().slice(0, 140)}`).join('\n');
/** None of these anywhere, but for the files named, each with its reason. */
const none = (label: string, sign: RegExp, allowed: Record<string, string> = {}, also: (l: Line) => boolean = () => false) => {
  const found = all.filter((l) => sign.test(l.text) && !isNote(l.text) && !(l.file in allowed) && !also(l));
  check(label, found.length === 0, shown(found));
  // an exception nobody uses any more is taken off the list
  const idle = Object.keys(allowed).filter((f) => !all.some((l) => l.file === f && sign.test(l.text)));
  check(`${label}: every exception is still needed`, idle.length === 0, idle.join(', '));
};

// 1. Glass: every surface is solid
none('no blur, no see-through surface', /backdrop-filter|backdrop-blur|--glass|--frost/);
check('the see-through slider is gone', !existsSync('src/lib/glass.ts') && !existsSync('src/features/settings/GlassCard.tsx'));

// 2. Glow: one flat page, gradients only where they are data
none('no glow and no gradient behind anything', /--glow|(?:linear|radial|conic)-gradient|bg-gradient/, {
  'src/features/pipeline/Pictures.tsx': 'stripes mark a tidy-up of many clients in one go on the weekly bars',
  'src/features/map/map.css': 'the ring round a circle of homes shows each provider\'s share',
  'src/lib/providerColours.ts': 'the same shares, as a ring and as a bar',
});

// 3. Cream: no pale yellow, and no brown version of it in the dark
none('no cream by name, and no gold: that is the logo\'s alone', /--gold\b|--gold-|--brass|--note-(?:bg|fg|border)|--wash-|keel-flat/);
const OWN_COLOURS: Record<string, string> = {
  'src/lib/mailerFormat.ts': 'emails keep their own look',
  'src/lib/clientColours.ts': 'colours each person picks for their own clients',
  'src/lib/providerColours.ts': 'a colour per provider on the map',
};
const creamy = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), light = (max + min) / 2, spread = max - min;
  if (spread < 0.03 || max !== r || b !== min) return false; // grey, or not on the yellow and brown side
  const hue = (60 * (g - b)) / spread;
  return hue >= 20 && hue <= 65 && (light > 0.82 || (light < 0.3 && light > 0.03));
};
const cream = all.filter((l) => !isNote(l.text) && !(l.file in OWN_COLOURS) && (l.text.match(/#[0-9a-fA-F]{6}\b/g) ?? []).some(creamy));
check('no pale yellow and no brown', cream.length === 0, shown(cream));

// 4 and 5. Sparkles and pulsing. The flow lines, the pen drawings and a red badge's pop (pen and flow, 1 January 2027) each play once
// and stop; only the spinner on a busy button goes round, for as long as it is busy
none('no sparkle', /sparkle|✨|🪄/i);
none('nothing pulses', /keel-ping|animate-(?:ping|pulse|bounce)/);
none('nothing loops but the busy spinner', /^(?!\.keel-spin \{).*\binfinite\b|repeatCount="indefinite"/);

// 6. One typeface
none('no code font', /font-mono|monospace/, {
  'src/features/money/InvoicePage.tsx': 'the invoice keeps its own look',
  'src/styles/tokens.css': 'where the invoice\'s typeface is named',
  'src/index.css': 'says code, kbd and pre use the page\'s own typeface',
});

// 7. Sentence case
none('no small capitals', /(?<![\w.])uppercase\b|(?<![\w-])tracking-(?!tight)|text-transform/, {
  'src/features/money/InvoicePage.tsx': 'the invoice keeps its own look',
  'src/features/settings/ProvidersTab.tsx': 'a provider\'s tag and postcode are typed in capitals',
  'src/features/properties/EditProperty.tsx': 'a postcode is typed in capitals',
}, (l) => l.file === 'src/lib/format.ts');

// 8. One box deep: a card's heading has no line under it and no tile round its icon, and only Card draws a card
const card = readFileSync('src/components/ui/Card.tsx', 'utf8');
check('no line under a card\'s heading', !/border-b/.test(card.slice(card.indexOf('export function CardHeader'))));
const PANES: Record<string, string> = {
  'src/components/ui/Card.tsx': 'Card itself', 'src/components/ui/Visuals.tsx': 'a figure at the top of Home, never inside a card',
  'src/features/settings/SettingsPage.tsx': 'the Save bar at the foot of Settings',
};
const panes = all.filter((l) => /['"` ]keel-pane\b/.test(l.text) && !isNote(l.text) && !(l.file in PANES) && !l.file.endsWith('.css'));
check('only Card draws a card', panes.length === 0, shown(panes));

// 9. Pills: these are said in words on the row, so none may take a background again
const WORDS: Array<[string, string]> = [
  ['src/features/progress/Progress.tsx', 'DealChip'], ['src/features/progress/Progress.tsx', 'StuckChip'],
  ['src/features/requests/RequestSheet.tsx', 'RequestChip'], ['src/features/pipeline/Outreach.tsx', 'OutreachChip'],
  ['src/features/properties/Lha.tsx', 'LhaChip'], ['src/features/properties/WhatsApp.tsx', 'SentTag'],
  ['src/features/properties/MatchBits.tsx', 'IncomeTag'], ['src/features/properties/MatchBits.tsx', 'ProspectTag'],
  ['src/features/properties/MatchBits.tsx', 'FitBadge'], ['src/features/properties/MatchBits.tsx', 'InTheWay'],
];
for (const [file, name] of WORDS) {
  const text = readFileSync(file, 'utf8'), from = text.indexOf(`export function ${name}(`);
  const body = from < 0 ? '' : text.slice(from, text.indexOf('\n}', from));
  check(`${name} is words, not a pill`, body.length > 0 && !/bg-\[|background|keel-flag/.test(body), from < 0 ? `      ${name} is not in ${file}` : '');
}

// 10. Words: no full stop on a heading or a button, no em dash. A database note's title is the first sentence of the note
const stops = all.filter((l) => !isNote(l.text) && !/UpdateNote/.test(l.text)
  && (/<(?:CardHeader|PageHeader|Empty|Section|Panel)\b[^>]*\btitle="[^"]*\."/.test(l.text) || /<h[1-4][^>]*>[^<{]*\.<\/h/.test(l.text) || /<Button[^>]*>[^<{]*[a-z]\.<\/Button>/.test(l.text)));
check('no full stop on a heading or a button', stops.length === 0, shown(stops));
const dash = all.filter((l) => l.text.includes('\u2014') && !isNote(l.text) && !/\[[^\]]*\u2014[^\]]*\]/.test(l.text) && !/\/\/[^'"`]*\u2014/.test(l.text));
check('no em dash on screen', dash.length === 0, shown(dash));

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
