// The pen on the page (1 January 2027). Two kinds:
//  - lines: a ruled line, the line under a title, a box round the one thing to do, a ring round what is late. Plain SVG,
//    stretched to fit, so they never move anything and are sharp on any screen;
//  - shading (PenPicture): your ballpoint drawing. It draws itself once, then stays still, and is simply there from the
//    start for anyone with Reduce motion on. Only for the buckets, sign in, the loading screen and empty pages.

import { useEffect, useRef } from 'react';
import { BOAT, penOn, SCENE } from '../../lib/pen';
import type { Inks, Picture } from '../../lib/pen';

export type Ink = 'text' | 'quiet' | 'action' | 'good' | 'late' | 'line';
const ink = (i: Ink) => `var(--${i})`;
const steady = { vectorEffect: 'non-scaling-stroke', strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' } as const;

/** A line ruled right across, as at the top of a list. */
export function PenRule({ colour = 'text', width = 1.5, flip = false, className = '' }: { colour?: Ink; width?: number; flip?: boolean; className?: string }) {
  return (
    <svg aria-hidden width="100%" height="5" viewBox="0 0 1000 5" preserveAspectRatio="none" className={`block overflow-visible ${className}`}>
      <path {...steady} d={flip ? 'M0 2.2C210 3.9 380 1.2 590 2.9S880 1.4 1000 2.8' : 'M0 3.1C170 1.5 430 4 620 2.1S890 3.6 1000 2'} stroke={ink(colour)} strokeWidth={width} />
    </svg>
  );
}

/** The quick line under a title, a chosen tab or the page you are on. As wide as whatever holds it. */
export function PenUnderline({ colour = 'text', width = 2.2, className = '' }: { colour?: Ink; width?: number; className?: string }) {
  return (
    <svg aria-hidden width="100%" height="9" viewBox="0 0 100 9" preserveAspectRatio="none" className={`block overflow-visible ${className}`}>
      <path {...steady} d="M1 4.6C28 1.4 66 5.6 99 2.6C72 6.4 50 5.4 30 7.6" stroke={ink(colour)} strokeWidth={width} />
    </svg>
  );
}

/** A box ruled by hand round the one thing to do: four lines that run past the corners. Put it first in something `relative`. */
export function PenBox({ colour = 'action', width = 2 }: { colour?: Ink; width?: number }) {
  return (
    <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      <path {...steady} d="M-1.2 .6C30 -.5 66 1 101.3 .1M99.6 -2.2C100.3 32 99.2 70 99.9 102M101.6 99.5C70 100.6 34 99 -1.5 100.2M.3 102.4C-.4 68 .7 30 .1 -1.8" stroke={ink(colour)} strokeWidth={width} />
    </svg>
  );
}

/** A ring round a few words, as you would circle something late. */
export function PenRing({ children, colour = 'late', className = '' }: { children: React.ReactNode; colour?: Ink; className?: string }) {
  return (
    <span className={`relative mx-[11px] inline-block whitespace-nowrap ${className}`} style={{ color: ink(colour) }}>
      <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute overflow-visible" style={{ inset: '-5px -11px', width: 'calc(100% + 22px)', height: 'calc(100% + 10px)' }}>
        <path {...steady} d="M22 10C52 -3 92 6 98 42C103 80 70 99 42 97C14 95 -2 74 2 46C5 22 26 5 62 4" stroke={ink(colour)} strokeWidth={1.9} />
      </svg>
      {children}
    </span>
  );
}

// ── Shading ────────────────────────────────────────────────────────

const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const DRAWN = new Set<string>();   // pictures already drawn since Keel was opened: coming back to a page does not draw them again
const TAKES = 1500;

/** One of the pen pictures, in the colours of the page. `name` says which it is, so that it draws itself only once. */
export function PenPicture({ picture, name, main = 'action', accent = 'late', className = '', style }: {
  picture: Picture; name: string; main?: Ink; accent?: Ink; className?: string; style?: React.CSSProperties;
}) {
  const at = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = at.current;
    if (!canvas) return;
    const inks = (): Inks => {
      const css = getComputedStyle(document.documentElement);
      const of = (i: string) => css.getPropertyValue(`--${i}`).trim();
      return { paper: of('page'), rule: of('rule'), main: of(main), accent: of(accent) };
    };
    let draw = penOn(canvas, picture), raf = 0, done = still() || DRAWN.has(name);
    let wide = canvas.clientWidth;
    const all = () => draw?.(inks(), 1);
    if (done) all();
    else {
      let from = 0, last = 0;
      const step = (now: number) => {
        from ||= now;
        const p = Math.min(1, (now - from) / TAKES);
        if (p === 1 || now - last > 55) { last = now; draw?.(inks(), p); }
        if (p < 1) raf = requestAnimationFrame(step); else { done = true; DRAWN.add(name); }
      };
      raf = requestAnimationFrame(step);
    }
    // turned on its side, or light and dark switched: the finished picture, straight away
    const finish = () => { cancelAnimationFrame(raf); done = true; DRAWN.add(name); all(); };
    const resized = new ResizeObserver(() => { if (canvas.clientWidth === wide) return; wide = canvas.clientWidth; draw = penOn(canvas, picture); finish(); });
    resized.observe(canvas);
    const themed = new MutationObserver(finish);
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => { cancelAnimationFrame(raf); resized.disconnect(); themed.disconnect(); };
  }, [picture, name, main, accent]);
  return <canvas ref={at} aria-hidden className={`block w-full ${className}`} style={style} />;
}

/** London, the river and the house on a boat. */
export const PenScene = ({ className = '' }: { className?: string }) => <PenPicture picture={SCENE} name="scene" className={className} />;
/** The house on a boat. */
export const PenBoat = ({ className = '', name = 'boat' }: { className?: string; name?: string }) => <PenPicture picture={BOAT} name={name} className={className} />;
