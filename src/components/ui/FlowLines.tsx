// The flow lines on a loading screen (2 January 2027, his words: "between loading screens add the flow"): the same wavy lines as
// between the tabs (lib/flow.ts), drawn once round what is loading, and then still. Nothing waits for them: the page takes their
// place the moment it is ready, and a page that is there straight away never shows them.
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { LINES, outline } from '../../lib/flow';
import { linesWhileLoading } from '../../lib/loadingLines';

const SIZE = 800, MIDDLE = SIZE / 2, INK = ['action', 'text', 'action', 'good'];
/** One wavy line as a path, curved from the middle of one step to the middle of the next. */
function wavy(r: number, k: number): string {
  const at = outline(MIDDLE, MIDDLE, r, k, 72), mid = (i: number) => { const a = at[i], b = at[i + 1] ?? at[1]; return `${((a[0] + b[0]) / 2).toFixed(1)} ${((a[1] + b[1]) / 2).toFixed(1)}`; };
  return `M${mid(0)}${at.slice(1).map((p, i) => `Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${mid(i + 1)}`).join('')}`;
}

// one loading screen often takes the place of another (the page's code, then its clients): the lines carry on, not start again
let began = 0, gone = -Infinity;
const SAME = 400;
function soFar(): number {
  const now = performance.now();
  if (now - gone > SAME) began = now;
  return now - began;
}

/** `from` is how far from the middle the first line is, in hundredths of the drawing. */
export function FlowLines({ from = 6, className = '' }: { from?: number; className?: string }) {
  const [start] = useState(() => (linesWhileLoading() ? soFar() : null));
  useEffect(() => () => { gone = performance.now(); }, []);
  if (start === null) return null;
  return (
    <svg aria-hidden viewBox={`0 0 ${SIZE} ${SIZE}`} className={`pointer-events-none absolute overflow-visible ${className}`} fill="none" strokeLinecap="round">
      {Array.from({ length: LINES }, (_, n) => (
        <path key={n} d={wavy((from / 100) * SIZE + n * (9 + n * 0.8), 1 - n * 0.07)} pathLength={1} className="keel-stroke" stroke={`var(--${INK[n % 4]})`} strokeWidth={n % 4 === 0 ? 4 : 1.8} strokeOpacity={1 - n / (LINES + 1)}
          style={{ '--d': '750ms', '--w': `${Math.round(150 + n * 40 - start)}ms` } as CSSProperties} />
      ))}
    </svg>
  );
}
