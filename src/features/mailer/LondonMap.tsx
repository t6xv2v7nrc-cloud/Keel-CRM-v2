import { useMemo } from 'react';
import { penBoroughs, cross, patch } from '../../lib/penDrawing';
import { LondonDrawing } from '../map/LondonDrawing';
import type { Drawn } from '../map/LondonDrawing';

export type Reach = 'gets' | 'off' | 'nobody' | 'none';
/** What each is called, and how it is drawn. Never told apart by colour alone: the strokes lean the other way, or it is crossed out. */
const REACH: Record<Reach, { words: string; drawn: Pick<Drawn, 'level' | 'ink' | 'way' | 'out'> }> = {
  gets: { words: 'Gets it', drawn: { level: 2, ink: 'good' } },
  off: { words: 'Left out by you', drawn: { level: 0, ink: 'text', out: true } },
  nobody: { words: 'Homes there, nobody to send to', drawn: { level: 2, ink: 'text', way: -1 } },
  none: { words: 'Not on the list', drawn: { level: 0, ink: 'text' } },
};
const ORDER: Reach[] = ['gets', 'off', 'nobody', 'none'];

/** London drawn in pen (the map on Properties, smaller): which councils this email reaches, with how many of its homes are in
 *  each. Tap a council to leave it out or put it back. Only the one right under the finger, as a tap changes who gets the
 *  email. It is simply there: nothing draws itself here. */
export function LondonMap({ reach, homes, onToggle }: { reach: (borough: string) => Reach; homes: Map<string, number>; onToggle: (borough: string) => void }) {
  const names = useMemo(() => penBoroughs().map((b) => b.name), []);
  const states = names.map((name) => ({ name, state: reach(name), n: homes.get(name) ?? 0 }));
  const places = new Map(states.map(({ name, state, n }): [string, Drawn] => [name, {
    ...REACH[state].drawn, shown: n ? String(n) : null, on: state === 'gets', fixed: state === 'nobody' || state === 'none',
    words: `${name}: ${REACH[state].words.toLowerCase()}${n ? `, ${n} ${n === 1 ? 'home' : 'homes'} in this email` : ''}`,
  }]));
  const get = states.filter((s) => s.state === 'gets').length;
  return (
    <div className="flex flex-col gap-2">
      <LondonDrawing places={places} onPick={(b) => { if (b) onToggle(b); }} exact says={`London: ${get} ${get === 1 ? 'council gets' : 'councils get'} this email`} />
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13.5px] text-[var(--quiet)]">
        {ORDER.filter((r) => states.some((s) => s.state === r)).map((r) => <span key={r} className="inline-flex items-center gap-1.5"><Patch reach={r} />{REACH[r].words}</span>)}
        {states.some((b) => b.n > 0) && <span>Numbers are homes in this email</span>}
      </div>
    </div>
  );
}

/** A little square of the same pen, for the key. */
function Patch({ reach }: { reach: Reach }) {
  const { level, ink, way, out } = REACH[reach].drawn;
  return (
    <svg aria-hidden viewBox="0 0 22 16" className="h-4 w-[22px] shrink-0 overflow-hidden">
      {level > 0 && <path d={patch(22, 16, level as 2, way)} fill="none" stroke={`var(--${ink})`} strokeWidth={1.1} />}
      <path d="M1 1.4L21 0.9L21.2 15.2L0.9 14.8Z" fill="none" stroke="var(--text)" strokeWidth={1.2} strokeLinejoin="round" />
      {out && <path d={cross(11, 8, 6, 4.5)} fill="none" stroke="var(--text)" strokeWidth={2} strokeLinecap="round" />}
    </svg>
  );
}
