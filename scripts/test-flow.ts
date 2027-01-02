// Checks the flow lines between tabs (lib/flow.ts, features/flow): when they play and when they never do, that the shape always
// covers the whole page before it is taken away, and that a slow phone gets fewer lines, never a longer animation.
// Run with: npx tsx scripts/test-flow.ts
import { readFileSync } from 'node:fs';
import { clipOf, fewer, FEWEST, FLOW_MS, flowLines, flowsBetween, LINES, more, outline, radiusAt, reach, sharpness } from '../src/lib/flow';
import { howItPlays } from '../src/lib/moments';
import { MAIN, MORE, placeAt } from '../src/lib/places';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${!ok && detail ? `\n      ${detail}` : ''}`);
  if (!ok) failed += 1;
};
const src = (f: string) => readFileSync(f, 'utf8');

// ── when they play ────────────────────────────────────────────────
const places = [...MAIN, ...MORE];
check('between any two of the main places', places.every((a) => places.every((b) => flowsBetween(placeAt(a.to), placeAt(b.to)) === (placeAt(a.to)?.to !== placeAt(b.to)?.to))));
check('not for the tab already open, or a filter on it', !flowsBetween(placeAt('/pipeline'), placeAt('/pipeline')));
check('not for a page that is none of them', !flowsBetween(placeAt('/pipeline'), placeAt('/nowhere')));
check('Full plays them, Small and Off do not', howItPlays('flow', 'full', false) === 'drawn' && !howItPlays('flow', 'small', false) && !howItPlays('flow', 'off', false));
check('Reduce Motion always wins: the page changes straight away', !howItPlays('flow', 'full', true));
check('and nothing plays before the person\'s own setting is known', !howItPlays('flow', null, false));
const waits = src('src/lib/loadingLines.ts'), around = src('src/components/ui/FlowLines.tsx'), css0 = src('src/index.css');
check('on a loading screen: once, never with Small, Off or Reduce Motion, and never in the way', /prefers-reduced-motion: reduce/.test(waits) && /m !== 'small' && m !== 'off'/.test(waits) && /pointer-events-none/.test(around) && /className="keel-stroke"/.test(around) && !/infinite|setInterval/.test(around) && !/\.keel-stroke \{[^}]*infinite/.test(css0));
check('the setting is kept on the device for the next one', /keepMovement\(m\)/.test(src('src/lib/momentNow.ts')));
const shell = src('src/Shell.tsx'), play = src('src/features/flow/flowPlay.ts'), pages = src('src/features/flow/Pages.tsx');
check('only a tab in the dock, the top bar or More asks for them', (shell.match(/flowFrom\(/g) ?? []).length === 2 && (shell.match(/onGo=\{flowFrom\}/g) ?? []).length === 2);
check('a tab opened with a key held does not', (shell.match(/!e\.metaKey && !e\.ctrlKey && !e\.shiftKey\) flowFrom/g) ?? []).length === 2);

// ── the shape ─────────────────────────────────────────────────────
const inside = (x: number, y: number, shape: readonly (readonly [number, number])[]) => {
  let yes = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i, i += 1) {
    const [xi, yi] = shape[i], [xj, yj] = shape[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) yes = !yes;
  }
  return yes;
};
const screens: Array<[string, number, number, number, number]> = [['a phone, Home', 360, 800, 42, 770], ['a phone, More', 390, 844, 350, 814], ['a computer, Home', 1280, 800, 170, 32], ['a wide computer, More', 1920, 1080, 660, 32]];
for (const [name, w, h, cx, cy] of screens) {
  const far = reach(cx, cy, { left: 0, top: 0, width: w, height: h });
  const corners = [[0, 0], [w, 0], [0, h], [w, h]];
  const covers = (p: number) => Array.from({ length: 24 }, (_, i) => outline(cx, cy, radiusAt(far, p), i * 1.9 + p * 2)).every((s) => corners.every(([x, y]) => inside(Math.min(w - 0.5, Math.max(0.5, x)), Math.min(h - 0.5, Math.max(0.5, y)), s)));
  check(`${name}: it has covered the page before it is taken away, however it wobbles`, covers(0.9) && !covers(0.3));
}
check('it starts from nothing', radiusAt(900, 0) === 0);
check('it takes under half a second', FLOW_MS === 450);
check('the clip is in the page\'s own measure', clipOf([[10, 20], [30.04, 40]], { left: 10, top: 5 }) === 'polygon(0.0px 15.0px,20.0px 35.0px)');

// ── the lines ─────────────────────────────────────────────────────
const drawn = (p: number, lines: number) => {
  const strokes: Array<{ ink: string; width: number; alpha: number }> = [];
  const x = { clearRect() {}, beginPath() {}, moveTo() {}, quadraticCurveTo() {}, stroke() { strokes.push({ ink: String(x.strokeStyle), width: x.lineWidth, alpha: x.globalAlpha }); }, strokeStyle: '', lineWidth: 0, globalAlpha: 1, lineJoin: '' };
  flowLines(x as unknown as CanvasRenderingContext2D, 390, 844, { cx: 195, cy: 814, r: 600, k: 1, p }, { blue: 'blue', black: 'black', green: 'green' }, lines);
  return strokes;
};
const full = drawn(0.5, LINES);
const count = (ink: string) => full.filter((s) => s.ink === ink).length;
check('mostly blue ink, some black, a little green', full.length === LINES && count('blue') > count('black') && count('blue') > count('green') && count('black') > 0 && count('green') > 0);
check('every fourth line is thick', full.every((s, i) => s.width === (i % 4 === 0 ? 3 : 1.3)));
check('they fade at the end', drawn(0.99, LINES).every((s) => s.alpha < 0.05) && drawn(0.6, LINES)[0].alpha === 1);
check('a slow phone gets fewer lines, never under six', drawn(0.5, FEWEST).length === FEWEST && fewer(LINES) < LINES && fewer(FEWEST) === FEWEST);
check('and they come back when it is smooth', more(FEWEST) > FEWEST && more(LINES) === LINES);
check('never drawn more than twice as sharp as it needs', sharpness(LINES, 3) === 2 && sharpness(FEWEST, 3) === 1 && sharpness(LINES, 1) === 1);
check('the time never changes with the device', (play.match(/FLOW_MS/g) ?? []).length >= 2 && !/FLOW_MS \*/.test(play));

// ── what it may not do ────────────────────────────────────────────
check('one canvas, made once and hidden when idle', (play.match(/createElement\('canvas'\)/g) ?? []).length === 1 && /if \(!canvas\) \{/.test(play) && /on\.hidden = true/.test(play) && !/<canvas/.test(pages));
const css = src('src/index.css');
check('it is never in the way of a tap', /\.keel-flow \{[^}]*pointer-events: none;/.test(css));
check('it is under the top bar and the dock, which do not move', /\.keel-flow \{[^}]*z-index: 20;/.test(css));
check('the page being left cannot be tapped, read out or tabbed into', /old\.inert = true/.test(play) && /ref=\{old\} aria-hidden/.test(pages));
check('it never holds the page up: nothing waits for it', !/await|preventDefault/.test(play + pages));
check('no film, no picture, no package', !/\.gif|\.mp4|\.webm|lottie|gsap|framer/.test(play + pages + src('package.json')));

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
