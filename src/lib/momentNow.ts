// What is playing on this screen right now: how much moves for this person, which drawing has the floor (never two), and the
// money that has just come in. The rules are in moments.ts.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { keepMovement } from './loadingLines';
import { howItPlays, together, wins } from './moments';
import type { Moment, Movement, Plays } from './moments';

let movement: Movement | null = null;
/** Shell says what the person's own setting is, once it has loaded. It is kept on the device for the next loading screen. */
export const setMovement = (m: Movement | null) => { if (m && m !== movement) keepMovement(m); movement = m; };
/** Reduce Motion on the phone or computer, which always wins. */
export const isStill = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
export const playsNow = (what: Plays) => howItPlays(what, movement, isStill());
/** The same for a drawing someone asked to see (Show me): whatever the setting, but still with Reduce Motion on. */
const asShown = (what: Moment) => howItPlays(what, 'full', isStill());

// ── who has the floor ─────────────────────────────────────────────
type How = 'drawn' | 'finished';
let floor: { id: number; moment: Moment } | null = null;
/** `total` is Keel's part of what was marked paid, null when nobody recorded it */
export interface MoneyIn { id: number; total: number | null; how: How }
let money: MoneyIn | null = null;
let ids = 0;
const watching = new Set<() => void>();
const tell = () => watching.forEach((f) => f());
const watch = (f: () => void) => { watching.add(f); return () => { watching.delete(f); }; };

function take(moment: Moment, asked = false): number | null {
  if (!asked && !wins(moment, floor?.moment ?? null)) return null;
  floor = { id: ++ids, moment };
  tell();
  return floor.id;
}
function leave(id: number | null) {
  if (id === null || floor?.id !== id) return;
  floor = null;
  tell();
}

/** A pop-up that may carry a drawing: how to draw it, or null for an ordinary one (the setting says so, something bigger is
 *  on the screen, or something bigger arrives). `shown`: from Show me, whatever the setting. */
export function useMoment(moment: Moment | null, shown = false): How | null {
  const [mine, setMine] = useState<{ id: number | null; how: How | null }>({ id: null, how: null });
  useEffect(() => {
    const how = moment && (shown ? asShown(moment) : playsNow(moment));
    if (!moment || !how) return;
    const id = take(moment, shown); // the newest one asked for is the one drawn
    setMine({ id, how }); // eslint-disable-line react-hooks/set-state-in-effect -- the floor is only known once it is on the page
    return () => leave(id);
  }, [moment, shown]);
  const has = useSyncExternalStore(watch, () => floor?.id ?? null);
  return mine.id !== null && mine.id === has ? mine.how : null;
}

const BOAT_MS = 4500;
/** The boat on the empty Do today bucket: it waits for the floor, sails in once, and then stays as it is for as long as the
 *  bucket is empty and on the screen. `onDrawn` is told as it starts. */
export function useBoat(due: boolean, onDrawn: () => void): How | null {
  const taken = useSyncExternalStore(watch, () => floor !== null);
  const [how, setHow] = useState<How | null>(null);
  const mine = useRef<number | null>(null);
  useEffect(() => {
    if (!due || how || taken) return;
    const plays = playsNow('done'), id = plays && take('done');
    if (!plays || !id) return;
    mine.current = id;
    setHow(plays); // eslint-disable-line react-hooks/set-state-in-effect -- the floor is only known once it is on the page
    onDrawn();
    setTimeout(() => leave(id), BOAT_MS);
  }, [due, how, taken, onDrawn]);
  useEffect(() => () => leave(mine.current), []);
  return due ? how : null;
}

/** Something was marked paid, and it has been saved. Another one while this is on the screen adds to it. */
export function moneyIn(part: number | null, shown = false) {
  const how = shown ? asShown('paid') : playsNow('paid');
  if (!how) return;
  if (money) { money = { ...money, total: together(money.total, part) }; tell(); return; }
  const id = take('paid', shown);
  if (id === null) return;
  money = { id, total: part, how };
  tell();
}
export function closeMoney() {
  if (!money) return;
  const { id } = money;
  money = null;
  leave(id);
  tell();
}
export const useMoneyIn = () => useSyncExternalStore(watch, () => money);
