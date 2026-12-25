// The glass stays readable at every point of the slider, over whatever is behind it, light and dark; the slider's figure
// is kept safely; and the page's own script agrees with lib/glass.ts. Run: npx tsx scripts/test-glass.ts
import { readFileSync } from 'node:fs';
import { GLASS_STANDARD, glassFrom, glassWords } from '../src/lib/glass';

let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  got ${JSON.stringify(got)}`}`); if (!ok) failed += 1; };

check('nothing saved is standard', glassFrom(null) === GLASS_STANDARD && glassFrom('') === GLASS_STANDARD && glassFrom('junk') === GLASS_STANDARD);
check('out of range is held to the ends', glassFrom('140') === 100 && glassFrom('-3') === 0 && glassFrom('35') === 35);
check('in words', glassWords(0) === 'Solid' && glassWords(GLASS_STANDARD) === 'Standard' && glassWords(100) === 'Clearest');

const css = readFileSync('src/styles/tokens.css', 'utf8');
const darkAt = css.indexOf("[data-theme='dark'], ");
const light = css.slice(0, darkAt), dark = css.slice(darkAt);
type Rgb = [number, number, number];
const hex = (s: string): Rgb => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) as Rgb;
const raw = (name: string, isDark: boolean): string => {
  const find = (block: string) => new RegExp(`--${name}:\\s*([^;]+);`).exec(block)?.[1].trim();
  const v = (isDark ? find(dark) : undefined) ?? find(light);
  if (!v) throw new Error(`no token --${name}`);
  return v;
};
const colour = (name: string, isDark: boolean): Rgb => { const v = raw(name, isDark); return v.startsWith('#') ? hex(v) : (v.split(/\s+/).slice(0, 3).map(Number) as Rgb); };
const alpha = (name: string, isDark: boolean, g: number) => 1 - g * Number(/var\(--glass\) \* ([\d.]+)/.exec(raw(name, isDark))![1]);
const over = (top: Rgb, a: number, under: Rgb): Rgb => top.map((c, i) => c * a + under[i] * (1 - a)) as Rgb;
const lum = (c: Rgb) => { const [r, g, b] = c.map((x) => { const v = x / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a: Rgb, b: Rgb) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const WHITE: Rgb = [255, 255, 255];
for (const isDark of [false, true]) {
  const mode = isDark ? 'dark' : 'light';
  // the worst it could ever have behind it: a whole block of one colour, not the blurred mix there really is
  const behind: Array<[string, Rgb]> = [['the page', colour('paper', isDark)], ['a card', colour('surface', isDark)], ['the main button', colour('accent', isDark)], ['navy', hex('#0A2342')], ['gold', hex('#E3B23C')]];
  let worst = 99, worstDock = 99, worstBar = 99, worstPane = 99;
  for (const g of [0, GLASS_STANDARD / 100, 1]) for (const [, b] of behind) {
    const glass = over(colour('pane-rgb', isDark), alpha('glass-a', isDark, g), b);
    worst = Math.min(worst, ratio(colour('ink', isDark), glass), ratio(colour('glass-ink-muted', isDark), glass));
  }
  // the navy, then its frost: the pale haze over it, a fine grain, and on the dock the paler patch of the page you are on
  const haze = (g: number, part = 1) => g * part * Number(/var\(--glass\) \* ([\d.]+)/.exec(raw('frost-a', isDark))![1]) + 0.015;
  const frosted = (a: number, b: Rgb, h: number) => over(colour('frost-rgb', isDark), h, over(colour('bar-rgb', isDark), a, b));
  for (const g of [0, 0.6, 1]) for (const b of [...behind.map((x) => x[1]), WHITE]) {
    const dock = frosted(alpha('dock-a', isDark, g), b, haze(g));
    worstDock = Math.min(worstDock, ratio(hex('#DCE6F4'), dock), ratio(WHITE, over(colour('frost-rgb', isDark), 0.16, dock)));
    worstBar = Math.min(worstBar, ratio(hex('#B9C9E0'), frosted(alpha('bar-a', isDark, g), b, haze(g, 0.6))));
  }
  // cards lie on the page and its glow only: sky at its strongest
  const glow = over([122, 178, 244], isDark ? 0.2 : 0.62, colour('paper', isDark));
  for (const g of [0, 0.6, 1]) worstPane = Math.min(worstPane, ratio(colour('ink-muted', isDark), over(colour('pane-rgb', isDark), alpha('pane-a', isDark, g), glow)));
  check(`${mode}: words on pop-ups and sheets, 4.5 to 1 or more over anything`, worst >= 4.5, worst.toFixed(2));
  check(`${mode}: the dock's labels, 4.5 to 1 or more over anything`, worstDock >= 4.5, worstDock.toFixed(2));
  check(`${mode}: the bar's quiet words, 4.5 to 1 or more over anything`, worstBar >= 4.5, worstBar.toFixed(2));
  check(`${mode}: quiet words on cards, 4.5 to 1 or more over the glow`, worstPane >= 4.5, worstPane.toFixed(2));
}
check('solid means solid', ['glass-a', 'pane-a', 'dock-a', 'bar-a'].every((n) => alpha(n, false, 0) === 1));
check('the navy is frosted, not shiny: no light along the top of the dock, its patch or the bar', (() => {
  const css2 = readFileSync('src/index.css', 'utf8');
  const part = (at: string) => css2.slice(css2.indexOf(at), css2.indexOf('}', css2.indexOf(at)));
  return ['.keel-dock {\n', '.keel-lens {', 'header.keel-bar::before {'].every((s) => css2.includes(s) && !/linear-gradient\(180deg|inset 0 1px 0/.test(part(s)));
})());
check('a device that asks for less transparency gets solid', /prefers-reduced-transparency: reduce\)[^{]*\{ :root \{ --glass: 0 !important/.test(css));

const html = readFileSync('index.html', 'utf8'), index = readFileSync('src/index.css', 'utf8'), pipe = readFileSync('src/features/pipeline/PipelinePage.tsx', 'utf8');
check('set before the first paint, from the same place', html.includes("localStorage.getItem('keel-glass')") && html.includes("setProperty('--glass'"));
check('the standard is the same in both places', css.includes(`:root { --glass: ${GLASS_STANDARD / 100}; }`));
check('the Pipeline list is solid', pipe.includes('keel-plain') && /\.keel-plain \{ --pane-a: 1; \}/.test(index));
check('the page never goes under the phone\'s clock', !/<meta name="viewport"[^>]*viewport-fit/.test(html));

console.log(failed ? `\n${failed} FAILED` : '\nAll glass checks pass');
process.exit(failed ? 1 : 0);
