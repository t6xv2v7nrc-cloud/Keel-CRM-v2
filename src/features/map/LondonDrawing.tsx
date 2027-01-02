// London, drawn in pen (lib/penDrawing.ts): borough outlines, the river, biro shading and a number on each, with the places
// outside London as small labels round the edge. No zoom, no drag: the page scrolls as it always does, and a tap picks a place.
// The map on Properties (PenMap.tsx) and the Mailer's small one (mailer/LondonMap.tsx) are both this drawing.

import { useId } from 'react';
import type { CSSProperties, MouseEvent } from 'react';
import { boroughUnder, crossed, FRAME, labelBox, LABEL_AT, penBoroughs, ringAt, shading, thames } from '../../lib/penDrawing';
import type { Level, Way } from '../../lib/penDrawing';
import './penmap.css';

export interface Drawn {
  /** as it is written: "9", "+3"; null for nothing */
  shown: string | null;
  /** how closely it is shaded, and in which ink */
  level: 0 | Level;
  ink: 'action' | 'text' | 'late' | 'good';
  /** what it is read out as: "Lewisham, 9 homes" */
  words: string;
  /** which way its strokes lean, when two kinds must be told apart without their colour */
  way?: Way;
  /** crossed out */
  out?: boolean;
  /** a switch, and whether it is on; left out, a tap picks it */
  on?: boolean;
  /** nothing to tap: it is only read out */
  fixed?: boolean;
}
const NONE: ReadonlyMap<string, Drawn> = new Map();

/** `turn` changes whenever the numbers are about something else, and the shading is drawn again; `first` draws the whole map,
 *  once. Neither is given when nothing should move. */
export function LondonDrawing({ places, labels = NONE, picked = null, onPick, draw = false, first = false, turn = '', exact, says = 'Map of London\'s boroughs' }: {
  places: ReadonlyMap<string, Drawn>;
  /** the labels to show round the edge, by their short name */
  labels?: ReadonlyMap<string, Drawn>;
  picked?: string | null;
  onPick: (place: string | null) => void;
  draw?: boolean; first?: boolean; turn?: string;
  /** only what is right under the tap, never the nearest: where a tap changes something. A mouse is told what each is */
  exact?: boolean;
  /** what the whole drawing is read out as */
  says?: string;
}) {
  const id = useId();
  const all = penBoroughs();
  const on = picked ? all.find((b) => b.name === picked) : undefined;
  const line = (wait: number, takes?: number): { className?: string; pathLength?: number; style?: CSSProperties } =>
    (draw ? { className: 'keel-pen-line', pathLength: 1, style: { '--w': `${wait.toFixed(2)}s`, ...(takes ? { '--d': `${takes}s` } : {}) } as CSSProperties } : {});
  const join = (...c: Array<string | undefined>) => c.filter(Boolean).join(' ');

  // what is under the tap, else the nearest borough to it: a thumb is bigger than Islington
  const tap = (e: MouseEvent<SVGSVGElement>) => {
    const hit = (e.target as Element).closest('[data-place]')?.getAttribute('data-place');
    if (hit) { onPick(hit === picked ? null : hit); return; }
    if (exact) return;
    const box = e.currentTarget.getBoundingClientRect(), k = FRAME.w / box.width;
    const near = boroughUnder((e.clientX - box.left) * k + FRAME.x, (e.clientY - box.top) * k + FRAME.y);
    if (near) onPick(near);
  };
  const button = (place: string, words: string, pressed = place === picked) => ({
    'data-place': place, role: 'button', tabIndex: 0, 'aria-label': words, 'aria-pressed': pressed,
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(place === picked ? null : place); } },
  });

  return (
    <svg viewBox={`${FRAME.x} ${FRAME.y} ${FRAME.w} ${FRAME.h}`} role="group" aria-label={says} className="keel-pen-map" onClick={tap}>
      <defs>{all.map((b) => (places.get(b.name)?.level ? <clipPath key={b.i} id={`${id}${b.i}`}><path d={b.d} /></clipPath> : null))}</defs>
      <g aria-hidden>
        {all.map((b) => {
          const at = places.get(b.name);
          if (!at?.level) return null;
          return (
            <g key={`${turn}/${b.i}/${at.level}`} clipPath={`url(#${id}${b.i})`}>
              {shading(b, at.level, at.way).map((s, n) => {
                const l = line((first ? 0.35 : 0) + (n ? 0.15 : 0) + (b.i % 7) * 0.03, 0.45);
                return <path key={n} {...l} d={s.d} className={join('keel-pen-hatch', l.className)} stroke={`var(--${at.ink})`} strokeWidth={s.width} opacity={s.opacity} />;
              })}
            </g>
          );
        })}
        {thames().map((s, i) => { const l = first ? line(0.15 + i * 0.08, 0.7) : {}; return <path key={i} {...l} d={s.d} className={join('keel-pen-river', l.className)} strokeWidth={s.width} opacity={s.opacity} />; })}
      </g>
      {all.map((b) => {
        const one = first ? line((b.i % 9) * 0.04) : {}, two = first ? line((b.i % 9) * 0.04 + 0.2) : {};
        const at = places.get(b.name), words = at?.words ?? b.name;
        return (
          <g key={b.i}>
            <path {...one} d={b.d} className={join('keel-pen-borough', at?.fixed ? 'is-fixed' : undefined, one.className)} {...(at?.fixed ? { role: 'img', 'aria-label': words } : button(b.name, words, at?.on))}>
              {exact && <title>{words}</title>}
            </path>
            <path {...two} d={b.d2} className={join('keel-pen-again', two.className)} aria-hidden />
            {at?.out && <path d={crossed(b)} className="keel-pen-out" aria-hidden />}
          </g>
        );
      })}
      {on && (() => {
        const l = line(0, 0.45), ring = line(0.2, 0.4);
        return (
          <g key={on.name} aria-hidden>
            <path {...l} d={on.d} className={join('keel-pen-on', l.className)} />
            {places.get(on.name)?.shown && <path {...ring} d={ringAt(on.x, on.y)} className={join('keel-pen-ring', ring.className)} />}
          </g>
        );
      })()}
      {Object.keys(LABEL_AT).map((o) => {
        const at = labels.get(o);
        if (!at) return null;
        const words = `${o} ${at.shown ?? '0'}`, b = labelBox(o, words);
        return (
          <g key={o} className={`keel-pen-label${o === picked ? ' is-on' : ''}`} {...button(o, at.words)}>
            <rect x={b.x - b.w / 2 - 4} y={b.y - 26} width={b.w + 8} height={52} />
            <path d={b.d} />
            <text x={b.x} y={b.y}>{words}</text>
          </g>
        );
      })}
      <g aria-hidden>{all.map((b) => { const n = places.get(b.name)?.shown; return n ? <text key={b.i} x={b.x} y={b.y} className="keel-pen-number">{n}</text> : null; })}</g>
    </svg>
  );
}
