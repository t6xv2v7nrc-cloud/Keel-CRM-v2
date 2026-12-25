import { useEffect, useRef } from 'react';

/** Someone came here for one list (from Data health, say): once it is on the page, bring it into view, once. */
export function useLandOn(id: string, wanted: boolean, ready = true) {
  const done = useRef(!wanted);
  useEffect(() => {
    if (done.current || !ready) return;
    // after the cards above it have found their height
    const t = window.setTimeout(() => {
      const el = document.getElementById(id);
      if (!el) return;
      done.current = true;
      el.scrollIntoView({ block: 'start' });
    }, 250);
    return () => window.clearTimeout(t);
  }, [id, ready]);
}
