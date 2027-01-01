// One "?" per page (1 January 2027): the help that used to sit beside every title is gathered behind the page's own "?".
// Each part of a page says which help belongs to it while it is on the screen, and the "?" lists them.

import { useEffect, useSyncExternalStore } from 'react';
import type { HelpTopic } from './help';

const here = new Map<HelpTopic, number>();
let list: HelpTopic[] = [];
const waiting = new Set<() => void>();
const changed = () => { list = [...here.keys()]; waiting.forEach((f) => f()); };

/** This part of the page has help of its own, for as long as it is on the screen. */
export function useHelpFor(topic: HelpTopic | undefined) {
  useEffect(() => {
    if (!topic) return;
    here.set(topic, (here.get(topic) ?? 0) + 1); changed();
    return () => { const left = (here.get(topic) ?? 1) - 1; if (left > 0) here.set(topic, left); else here.delete(topic); changed(); };
  }, [topic]);
}

/** The help for what is on the screen now, in the order the page shows it. */
export const useHelpHere = () => useSyncExternalStore((f) => { waiting.add(f); return () => { waiting.delete(f); }; }, () => list);
