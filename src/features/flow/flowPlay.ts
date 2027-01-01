// Playing the flow lines: which tab was tapped, and the half second after it. The sums are in lib/flow.ts, the two pages in
// Pages.tsx. The tap itself always goes to the page straight away; this only draws over what is already there.
import { clamp, clipOf, fewer, FLOW_MS, flowLines, flowsBetween, LINES, more, outline, radiusAt, reach, sharpness, SLOW_FRAME } from '../../lib/flow';
import type { Inks } from '../../lib/flow';
import { placeAt } from '../../lib/places';
import { playsNow } from '../../lib/momentNow';

interface Asked { to: string; cx: number; cy: number; page: DOMRect; at: number }
let asked: Asked | null = null;
let tapped: string | null = null;
let stop: (() => void) | null = null;
let pageNow: () => HTMLElement | null = () => null;
let played = 0, lines = LINES;
const OVER_ALL_MS = 1500;
/** a tap whose page has not come by then has gone somewhere else */
const FORGET = 6000;

/** Pages says where the page on show is. */
export function holdPages(page: () => HTMLElement | null) {
  pageNow = page;
  theCanvas();
  return () => { stop?.(); pageNow = () => null; canvas?.remove(); };
}

// the one canvas, made once and hidden when idle: under the top bar and the dock between tabs, over everything but the toasts
// for Money in (they are in different layers of the page, so it is put where it is wanted)
let canvas: HTMLCanvasElement | null = null;
function theCanvas(over = false): HTMLCanvasElement {
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.hidden = true;
    canvas.setAttribute('aria-hidden', 'true');
  }
  canvas.className = over ? 'keel-flow is-over' : 'keel-flow';
  const home = (!over && pageNow()?.closest('.keel-frame')) || document.body;
  if (canvas.parentElement !== home) home.appendChild(canvas);
  return canvas;
}

/** A tab was tapped: the next page spreads out from the middle of it. Called as it is tapped, before the page changes. */
export function flowFrom(tab: Element | null, to: string) {
  stop?.(); // one still playing is dropped: the newest tap always wins
  asked = null;
  tapped = to;
  const page = pageNow();
  if (!tab || !page || !playsNow('flow') || !flowsBetween(placeAt(window.location.pathname), placeAt(to))) return;
  const t = tab.getBoundingClientRect();
  asked = { to, cx: t.left + t.width / 2, cy: t.top + t.height / 2, page: page.getBoundingClientRect(), at: performance.now() };
}
/** Whether this page was come to by tapping its tab, lines or no lines: it opens at the top. Asked once. */
export const byTab = (pathname: string) => { const yes = tapped === pathname; tapped = null; return yes; };
export const askedFor = (pathname: string): Asked | null => (asked && asked.to === pathname && performance.now() - asked.at < FORGET ? asked : null);

const inksNow = (): Inks => {
  const css = getComputedStyle(document.documentElement), of = (n: string) => css.getPropertyValue(n).trim();
  return { blue: of('--action'), black: of('--text'), green: of('--good') };
};

/** Gets the one canvas ready for the screen it is on. */
function ready(on: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const sharp = sharpness(lines, window.devicePixelRatio), w = window.innerWidth, h = window.innerHeight;
  if (on.width !== Math.round(w * sharp) || on.height !== Math.round(h * sharp)) { on.width = Math.round(w * sharp); on.height = Math.round(h * sharp); }
  const x = on.getContext('2d');
  x?.setTransform(sharp, 0, 0, sharp, 0, 0);
  return x;
}

const LEFT = ['position', 'z-index', 'top', 'left', 'width', 'pointer-events'] as const;
const CAME = ['position', 'z-index', 'background', 'min-height', 'clip-path'] as const;

/** The new page spreads out over the old one. Hands back how to stop: everything is put back as if it had never played. */
export function play({ page, old, to, over }: { page: HTMLElement | null; old: HTMLElement | null; to: string; over: () => void }): () => void {
  const from = askedFor(to);
  asked = null;
  const on = theCanvas(), x = ready(on);
  if (!page || !old || !x || !from || document.hidden) { over(); return () => {}; }

  // the page being left, exactly where it was on the screen
  old.inert = true;
  const put = (el: HTMLElement, styles: Record<string, string>) => { for (const [k, v] of Object.entries(styles)) el.style.setProperty(k, v); };
  put(old, { position: 'fixed', 'z-index': '0', top: `${from.page.top}px`, left: `${from.page.left}px`, width: `${from.page.width}px`, 'pointer-events': 'none' });
  window.scrollTo(0, 0);
  const at = page.getBoundingClientRect(), top = at.top + window.scrollY;
  put(page, { position: 'relative', 'z-index': '1', background: 'var(--page)', 'min-height': `calc(100vh - ${Math.round(top)}px)`, 'clip-path': 'circle(0 at 0 0)' });

  const w = window.innerWidth, h = window.innerHeight, { cx, cy } = from;
  const far = reach(cx, cy, { left: 0, top: 0, width: w, height: h }), turn = played * 1.9;
  played += 1;
  return lineUp(on, x, FLOW_MS, (p) => {
    const r = radiusAt(far, p), k = turn + p * 2;
    page.style.setProperty('clip-path', clipOf(outline(cx, cy, r, k), { left: at.left, top: top - window.scrollY }));
    return { cx, cy, r, k, p };
  }, w, h, () => {
    for (const k of CAME) page.style.removeProperty(k);
    for (const k of LEFT) old.style.removeProperty(k);
    old.style.display = 'none';
    over();
  });
}

/** The lines on their own, over the whole screen from the middle of it: behind the banknote when money comes in. */
export function linesOverAll(): () => void {
  stop?.();
  const on = theCanvas(true), x = ready(on);
  if (!x || document.hidden) return () => {};
  const w = window.innerWidth, h = window.innerHeight, far = Math.hypot(w, h) * 0.75;
  return lineUp(on, x, OVER_ALL_MS, (p) => ({ cx: w / 2, cy: h / 2, r: far * p, k: 1 + p * 2, p }), w, h, () => {});
}

/** Draws the lines frame by frame for as long as they last, then clears up. Hands back how to stop early. */
function lineUp(on: HTMLCanvasElement, x: CanvasRenderingContext2D, ms: number, at: (p: number) => { cx: number; cy: number; r: number; k: number; p: number }, w: number, h: number, done: () => void): () => void {
  const inks = inksNow();
  let raf = 0, started = 0, last = 0, smooth = true, ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(raf);
    clearTimeout(latest);
    window.removeEventListener('resize', end);
    x.clearRect(0, 0, w, h);
    on.hidden = true;
    if (stop === end) stop = null;
    done();
  };
  const frame = (now: number) => {
    started ||= now;
    if (last && now - last > SLOW_FRAME) { smooth = false; lines = fewer(lines); ready(on); }
    last = now;
    const p = clamp((now - started) / ms);
    if (p >= 1) { if (smooth) lines = more(lines); end(); return; }
    flowLines(x, w, h, at(p), inks, lines);
    on.hidden = false;
    raf = requestAnimationFrame(frame);
  };
  stop = end;
  // the clock starts a frame after the new page is there, however long it took to come: a page does the rest of its own work
  // straight after its first frame, and the lines would jump over it
  raf = requestAnimationFrame(() => { raf = requestAnimationFrame(frame); });
  // whatever happens (the screen locked, turned on its side), the page is whole again
  const latest = window.setTimeout(end, ms + 1500);
  window.addEventListener('resize', end);
  return end;
}
