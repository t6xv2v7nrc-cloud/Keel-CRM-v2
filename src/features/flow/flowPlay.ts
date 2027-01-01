// Playing the flow lines: which tab was tapped, and the half second after it. The sums are in lib/flow.ts, the two pages in
// Pages.tsx. The tap itself always goes to the page straight away; this only draws over what is already there.
import { clamp, clipOf, fewer, FLOW_MS, flowLines, flowsBetween, LINES, more, outline, radiusAt, reach, sharpness, SLOW_FRAME } from '../../lib/flow';
import type { Inks } from '../../lib/flow';
import { placeAt } from '../../lib/places';
import { playsNow } from '../../lib/momentNow';

interface Asked { to: string; cx: number; cy: number; page: DOMRect; at: number }
let asked: Asked | null = null;
let stop: (() => void) | null = null;
let pageNow: () => HTMLElement | null = () => null;
let played = 0, lines = LINES;
/** a tap whose page has not come by then has gone somewhere else */
const FORGET = 6000;

/** Pages says where the page on show is. */
export function holdPages(now: () => HTMLElement | null) {
  pageNow = now;
  return () => { pageNow = () => null; };
}

/** A tab was tapped: the next page spreads out from the middle of it. Called as it is tapped, before the page changes. */
export function flowFrom(tab: Element | null, to: string) {
  stop?.(); // one still playing is dropped: the newest tap always wins
  asked = null;
  const page = pageNow();
  if (!tab || !page || !playsNow('flow') || !flowsBetween(placeAt(window.location.pathname), placeAt(to))) return;
  const t = tab.getBoundingClientRect();
  asked = { to, cx: t.left + t.width / 2, cy: t.top + t.height / 2, page: page.getBoundingClientRect(), at: performance.now() };
}
export const askedFor = (pathname: string): Asked | null => (asked && asked.to === pathname && performance.now() - asked.at < FORGET ? asked : null);

const inksNow = (): Inks => {
  const css = getComputedStyle(document.documentElement), of = (n: string) => css.getPropertyValue(n).trim();
  return { blue: of('--action'), black: of('--text'), green: of('--good') };
};

/** Gets the one canvas ready for the screen it is on. */
function ready(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const sharp = sharpness(lines, window.devicePixelRatio), w = window.innerWidth, h = window.innerHeight;
  if (canvas.width !== Math.round(w * sharp) || canvas.height !== Math.round(h * sharp)) { canvas.width = Math.round(w * sharp); canvas.height = Math.round(h * sharp); }
  const x = canvas.getContext('2d');
  x?.setTransform(sharp, 0, 0, sharp, 0, 0);
  return x;
}

const LEFT = ['position', 'z-index', 'top', 'left', 'width', 'pointer-events'] as const;
const CAME = ['position', 'z-index', 'background', 'min-height', 'clip-path'] as const;

/** The new page spreads out over the old one. Hands back how to stop: everything is put back as if it had never played. */
export function play({ page, old, canvas, to, over }: {
  page: HTMLElement | null; old: HTMLElement | null; canvas: HTMLCanvasElement | null; to: string; over: () => void;
}): () => void {
  const from = askedFor(to);
  asked = null;
  const x = canvas && ready(canvas);
  if (!page || !old || !canvas || !x || !from || document.hidden) { over(); return () => {}; }

  // the page being left, exactly where it was on the screen
  old.inert = true;
  const put = (el: HTMLElement, styles: Record<string, string>) => { for (const [k, v] of Object.entries(styles)) el.style.setProperty(k, v); };
  put(old, { position: 'fixed', 'z-index': '0', top: `${from.page.top}px`, left: `${from.page.left}px`, width: `${from.page.width}px`, 'pointer-events': 'none' });
  window.scrollTo(0, 0);
  const at = page.getBoundingClientRect(), top = at.top + window.scrollY;
  put(page, { position: 'relative', 'z-index': '1', background: 'var(--page)', 'min-height': `calc(100vh - ${Math.round(top)}px)`, 'clip-path': 'circle(0 at 0 0)' });

  const w = window.innerWidth, h = window.innerHeight, { cx, cy } = from;
  const far = reach(cx, cy, { left: 0, top: 0, width: w, height: h }), inks = inksNow(), turn = played * 1.9;
  played += 1;
  let raf = 0, started = 0, last = 0, smooth = true, ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(raf);
    clearTimeout(latest);
    window.removeEventListener('resize', end);
    x.clearRect(0, 0, w, h);
    canvas.hidden = true;
    for (const k of CAME) page.style.removeProperty(k);
    for (const k of LEFT) old.style.removeProperty(k);
    old.style.display = 'none';
    if (stop === end) stop = null;
    over();
  };
  const frame = (now: number) => {
    started ||= now;
    if (last && now - last > SLOW_FRAME) { smooth = false; lines = fewer(lines); ready(canvas); }
    last = now;
    const p = clamp((now - started) / FLOW_MS);
    if (p >= 1) { if (smooth) lines = more(lines); end(); return; }
    const r = radiusAt(far, p), k = turn + p * 2;
    page.style.setProperty('clip-path', clipOf(outline(cx, cy, r, k), { left: at.left, top: top - window.scrollY }));
    flowLines(x, w, h, { cx, cy, r, k, p }, inks, lines);
    canvas.hidden = false;
    raf = requestAnimationFrame(frame);
  };
  stop = end;
  // the clock starts a frame after the new page is there, however long it took to come: a page does the rest of its own work
  // straight after its first frame, and the lines would jump over it
  raf = requestAnimationFrame(() => { raf = requestAnimationFrame(frame); });
  // whatever happens (the screen locked, turned on its side), the page is whole again
  const latest = window.setTimeout(end, FLOW_MS + 1500);
  window.addEventListener('resize', end);
  return end;
}
