// One of the pen moments, drawn by hand once (lib/drawings.ts), or already finished when nothing should move.
import type { CSSProperties } from 'react';
import { DRAWINGS } from '../../lib/drawings';
import type { Stroke } from '../../lib/drawings';
import type { Moment } from '../../lib/moments';

const when = (at: number, takes?: number) => ({ '--w': `${at.toFixed(3)}s`, ...(takes ? { '--d': `${takes}s` } : {}) }) as CSSProperties;

/** a line as a pen leaves it: twice, the second lighter and a hair off the first */
const line = (s: Stroke, key: string) => [0, 1].map((i) => (
  <path key={`${key}-${i}`} className="keel-stroke" pathLength={1} d={s.d} stroke={`var(--${s.ink})`} strokeWidth={i ? s.width * 0.6 : s.width}
    transform={i ? 'translate(.9 .7)' : undefined} strokeOpacity={i ? 0.55 : undefined} style={when(s.at + i * 0.06, s.takes)} />
));

export function Drawing({ moment, how, className = '' }: { moment: Moment; how: 'drawn' | 'finished'; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 160 120" className={`keel-ink ${how === 'finished' ? 'is-finished' : ''} ${className}`}>
      {DRAWINGS[moment].map((p, i) => (
        p.kind === 'line' ? line(p, String(i))
          : p.kind === 'new' ? (
            <g key={i} className="keel-ink-new" style={when(p.at)}>
              <circle cx={p.x} cy={p.y} r={11} fill="var(--badge)" />
              <text x={p.x} y={p.y + 4.5} textAnchor="middle" fill="var(--on-badge)" fontSize={13} fontWeight={600}>1</text>
            </g>
          ) : <g key={i} className={`keel-ink-${p.kind}`} style={when(p.at)}>{p.lines.map((s, n) => line(s, `${i}-${n}`))}</g>
      ))}
    </svg>
  );
}
