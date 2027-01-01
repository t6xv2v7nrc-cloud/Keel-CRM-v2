// The pen moments (pen and flow, 1 January 2027): the few times something good or new is drawn in ballpoint, each once, and
// what plays for whom. Everything here is the rule; the drawings are in drawings.ts, and features/flow plays them.
//
// Never anything when a deal falls through, a client is lost or rejected, someone goes on ice or money is late: there is no
// name for those here, so nothing can ask for them. scripts/test-moments.ts checks it.

/** My settings, Pen and movement: everything, only the small things (badges and pop-up drawings), or nothing. */
export type Movement = 'full' | 'small' | 'off';
export const MOVEMENTS: ReadonlyArray<{ key: Movement; label: string }> = [
  { key: 'full', label: 'Full' }, { key: 'small', label: 'Small' }, { key: 'off', label: 'Off' },
];

export type Moment = 'paid' | 'moved' | 'viewing' | 'client' | 'reply' | 'done';
/** where it is drawn: over the whole screen, in a pop-up, or on the empty Do today bucket */
type Place = 'screen' | 'popup' | 'bucket';
export const MOMENTS: Readonly<Record<Moment, { label: string; when: string; place: Place; /** the bigger one wins */ rank: number }>> = {
  paid: { label: 'Money in', when: 'When you mark something paid on Finances', place: 'screen', rank: 3 },
  moved: { label: 'Moved in', when: 'When a client is marked moved in', place: 'popup', rank: 2 },
  viewing: { label: 'Viewing booked', when: 'When a viewing gets a date and time', place: 'popup', rank: 1 },
  client: { label: 'New client', when: 'When something new lands in the Bin while Keel is open', place: 'popup', rank: 1 },
  reply: { label: 'They replied', when: 'When an officer writes back', place: 'popup', rank: 1 },
  done: { label: 'All done today', when: 'When you clear the last thing in Do today, once a day', place: 'bucket', rank: 1 },
};
export const EVERY_MOMENT = Object.keys(MOMENTS) as Moment[];

/** The lines between tabs, a badge's pop, or a moment. */
export type Plays = 'flow' | 'badge' | Moment;
/** How it plays: drawn, already finished (Reduce Motion is on: nothing moves), or not at all. `movement` is null until the
 *  person's own setting has loaded, and nothing plays before then. */
export function howItPlays(what: Plays, movement: Movement | null, still: boolean): 'drawn' | 'finished' | null {
  if (!movement || movement === 'off') return null;
  const small = what === 'badge' || (what !== 'flow' && MOMENTS[what].place === 'popup');
  if (movement === 'small' && !small) return null;
  if (!still) return 'drawn';
  return what === 'flow' || what === 'badge' ? null : 'finished';
}

/** Two at once are never stacked: the bigger one is drawn and the other is an ordinary pop-up. Level, the first one stays. */
export const wins = (asked: Moment, showing: Moment | null) => !showing || MOMENTS[asked].rank > MOMENTS[showing].rank;

/** Several payments marked while Money in is on the screen are one Money in, with the total. Null is a part nobody recorded. */
export const together = (was: number | null, now: number | null): number | null => (was === null && now === null ? null : Math.round(((was ?? 0) + (now ?? 0)) * 100) / 100);

/** All done today: the count went from something to nothing in front of them, and it has not been drawn yet today. */
export const allDone = (was: number | null, now: number, today: string, lastDrawn: string | null) => was !== null && was > 0 && now === 0 && lastDrawn !== today;
