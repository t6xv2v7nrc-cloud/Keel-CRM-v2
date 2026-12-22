import { useMemo } from 'react';
import { drawnBoroughs } from '../../lib/boroughShapes';

export type Reach = 'gets' | 'off' | 'nobody' | 'none';
export const REACH: Record<Reach, { colour: string; opacity: number; words: string }> = {
  gets: { colour: 'var(--viz-in)', opacity: 0.85, words: 'Gets it' },
  off: { colour: 'var(--viz-due)', opacity: 0.35, words: 'Left out by you' },
  nobody: { colour: 'var(--viz-late)', opacity: 0.75, words: 'Homes there, nobody to send to' },
  none: { colour: 'var(--viz-none)', opacity: 0.35, words: 'Not on the list' },
};

/** A small map of London: which councils this email reaches, with how many of its homes are in each. Tap a council to
 *  leave it out or put it back. */
export function LondonMap({ reach, homes, onToggle }: { reach: (borough: string) => Reach; homes: Map<string, number>; onToggle: (borough: string) => void }) {
  const { width, height, boroughs } = useMemo(() => drawnBoroughs(), []);
  const states = boroughs.map((b) => ({ ...b, state: reach(b.name), n: homes.get(b.name) ?? 0 }));
  const used = (['gets', 'off', 'nobody', 'none'] as Reach[]).filter((r) => states.some((s) => s.state === r));
  return (
    <div className="flex flex-col gap-2">
      <svg viewBox={`-2 -2 ${width + 4} ${height + 4}`} className="block w-full" role="group" aria-label={`London: ${states.filter((s) => s.state === 'gets').length} councils get this email`}>
        {states.map((b) => {
          const can = b.state === 'gets' || b.state === 'off';
          const words = `${b.name}: ${REACH[b.state].words.toLowerCase()}${b.n ? `, ${b.n} ${b.n === 1 ? 'home' : 'homes'} in this email` : ''}`;
          return (
            <path key={b.name} d={b.d} fill={REACH[b.state].colour} fillOpacity={REACH[b.state].opacity} fillRule="evenodd" stroke="var(--surface)" strokeWidth={1.5} strokeLinejoin="round"
              className={can ? 'cursor-pointer outline-none hover:brightness-110 focus-visible:stroke-[var(--gold)] focus-visible:[stroke-width:3]' : ''}
              {...(can ? { role: 'button', tabIndex: 0, 'aria-pressed': b.state === 'gets', 'aria-label': words, onClick: () => onToggle(b.name),
                onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(b.name); } } } : {})}>
              <title>{words}</title>
            </path>
          );
        })}
        {states.filter((b) => b.n > 0).map((b) => (
          <text key={b.name} x={b.cx} y={b.cy} textAnchor="middle" dominantBaseline="central" className="pointer-events-none select-none tabular-nums" fontSize={13} fontWeight={700}
            fill="var(--ink)" stroke="var(--surface)" strokeWidth={3} paintOrder="stroke">{b.n}</text>
        ))}
      </svg>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--ink-muted)]">
        {used.map((r) => <span key={r} className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-[3px]" style={{ background: REACH[r].colour, opacity: REACH[r].opacity }} />{REACH[r].words}</span>)}
        {states.some((b) => b.n > 0) && <span>Numbers are homes in this email</span>}
      </div>
    </div>
  );
}
